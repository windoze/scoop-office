import { panelEdit } from "./panel-engine.mjs";
import { columnName, workbookLocalMillis, workbookProjection } from "./calculate.mjs";

// Keep file indexes and view objects in the browser. The Wasm port supplies
// the exact sparse changes, including deletions, after validating the batch.
const key = (c) => c.row * 16384 + c.col;
function delta(model, changes) {
  const groups = new Map();
  for (const { index, after } of changes) {
    if (!groups.has(index)) groups.set(index, new Map());
    groups.get(index).set(key(after), after);
  }
  const areas = [];
  let maxStyle = 0;
  for (const [index, entries] of groups) {
    const page = model.sheets[index];
    const selected = (c) => entries.has(key(c));
    const before = page.cells.filter(selected);
    const previous = new Map(before.map((c) => [key(c), c]));
    const after = [];
    for (const [id, cell] of entries) {
      if (!cell.remove) {
        after.push({ ...cell, id: previous.get(id)?.id, changed: true });
        maxStyle = Math.max(maxStyle, cell.style ?? 0);
      }
    }
    areas.push({ page, ids: new Set(entries.keys()), selected, before, after });
  }
  const replace = (side) => {
    for (const area of areas)
      area.page.cells = area.page.cells
        .filter((c) => !area.selected(c))
        .concat(area[side].map((c) => ({ ...c })));
  };
  const { index, after } = changes[0];
  const location = model.sheets[index].name + "!" + columnName(after.col) + (after.row + 1) +
    (changes.length > 1 ? " 等 " + changes.length + " 格" : "");
  return { areas, maxStyle, location, apply: () => replace("after"), undo: () => replace("before") };
}

function excerpt(sheet, cell) {
  const { row, col, kind, value, formula, style } = cell;
  return { sheet, row, column: col, kind, value, formula, style: style ?? 0 };
}
function resultOf({ changes, localMillis, ...receipt }) {
  if (changes) {
    receipt.before = changes.filter(c => c.before).map(c => excerpt(c.sheet, c.before));
    receipt.after = changes.filter(c => !c.after.remove).map(c => excerpt(c.sheet, c.after));
  }
  return receipt;
}

// Validate wire types before JSON serialization can coerce invalid numbers
// or omit undefined fields. The library owns bounds, grants and dependencies.
function wireList(items, valid) {
  if (!Array.isArray(items)) return false;
  // Array.every skips holes, which turn into null in the wire payload.
  for (const item of items) if (!valid(item)) return false;
  return true;
}
const region = (r) => Number.isSafeInteger(r?.sheet) && r.range?.length === 4 &&
  wireList(r.range, Number.isSafeInteger);
const write = (w) => Number.isSafeInteger(w?.sheet) && Number.isSafeInteger(w.row) &&
  Number.isSafeInteger(w.column) && (w.style === undefined || Number.isSafeInteger(w.style)) &&
  (w.kind === undefined || typeof w.kind === "string") &&
  (w.value === undefined || typeof w.value === "string");

// Synchronous reads and status, promise-based delivery for previews, writes
// and decisions. A serialized call through Wasm validates, calculates and
// publishes without yielding between the precondition check and publication.
export function workbookConnections(doc, _calculate, blocked, publish) {
  let closed = false;
  const ports = new Set();
  const revision = () => doc.revision ?? 0;
  const structure = () => doc.structure ?? 0;
  let identified;
  function frame() {
    if (identified !== structure()) {
      const ids = panelEdit("sheet", { action: "ids", ids: doc.model.sheets.map(s =>
        Number.isSafeInteger(s.uid) ? s.uid : 0) });
      doc.model.sheets.forEach((s, i) => { s.uid = ids[i]; });
      identified = structure();
    }
    return { ...workbookProjection(doc.model), frameMillis: doc.localMillis };
  }
  function connect(source, access = {}) {
    const actor = source?.actor;
    if (closed || blocked() || typeof actor !== "string") throw Error("NoPermission");
    const { scope, document, write: direct, suggest, review } = access;
    if (scope == null && document !== true) throw Error("NoPermission");
    if (scope != null && !wireList(scope, region)) throw Error("InvalidRange");
    const port = panelEdit("sheet", {
      action: "connect", actor, document: scope == null, scope,
      write: direct === true, suggest: suggest === true, review: review === true,
    });
    const receipt = (code) => ({ code, actor, revision: revision() });
    const call = (action, data) => panelEdit("sheet", {
      ...data, action, port, revision: revision(), structure: structure(),
    });
    // Transfer the worksheet once per revision, including when read, preview
    // and approval all happen before the first background repaint.
    let sentRevision, sentStructure;
    function onFrame(action, data) {
      const fresh = sentRevision !== revision() || sentStructure !== structure();
      const result = call(action, fresh ? { ...frame(), ...data } : data);
      sentRevision = revision();
      sentStructure = structure();
      return result;
    }
    const live = () => ports.has(port);
    function cancel() {
      if (ports.delete(port)) call("cancel");
    }
    ports.add(port);
    const read = (spec) => {
      if (!live()) return receipt("Disconnected");
      if (!region(spec)) return receipt("NoPermission");
      try {
        const cells = onFrame("read", { region: spec }).map(c => ({
          ...excerpt(spec.sheet, c), spill: c.spill, arrayRef: c.arrayRef,
        }));
        return { ...receipt("OK"), cells, structure: structure() };
      } catch (error) {
        return receipt(error.message);
      }
    };
    function status(request) {
      if (!live()) return receipt("Disconnected");
      if (!Number.isSafeInteger(request)) return receipt("UnknownProposal");
      return { ...receipt("UnknownProposal"), ...resultOf(call("status", { request })) };
    }
    function deliver(action, data) {
      if (!live()) return receipt("Disconnected");
      if (blocked()) return receipt("Busy");
      let raw;
      try {
        raw = onFrame(action, { ...data, localMillis: workbookLocalMillis() });
      } catch {
        return receipt("CalculationFailed");
      }
      if (!raw.replayed && ["Applied", "Accepted"].includes(raw.code))
        publish(delta(doc.model, raw.changes), raw.code === "Accepted", actor, raw.localMillis);
      return resultOf(raw);
    }
    function send(action, request, base, writes, reads = []) {
      const plan = structuredClone({ request, base, writes, reads });
      return Promise.resolve().then(() => {
        if (!Number.isSafeInteger(request)) return receipt("SequenceGap");
        if (!Number.isSafeInteger(base)) return receipt("HistoryExpired");
        if (!wireList(plan.writes, write) || !wireList(plan.reads, region)) return receipt("InvalidRange");
        return deliver(action, plan);
      });
    }
    const decide = (action, request) => Promise.resolve().then(() =>
      Number.isSafeInteger(request) ? deliver(action, { request }) : receipt("UnknownProposal"));
    return Object.freeze({
      sheets: () => live() ? onFrame("sheets") : [],
      read,
      status,
      preview: (base, writes, reads) => send("preview", 0, base, writes, reads),
      submit: (...args) => send("submit", ...args),
      suggest: (...args) => send("suggest", ...args),
      accept: (n) => decide("accept", n),
      reject: (n) => decide("reject", n),
      cancel,
    });
  }
  return {
    connect,
    close() {
      closed = true;
      for (const port of ports) panelEdit("sheet", { action: "cancel", port });
      ports.clear();
    },
  };
}
