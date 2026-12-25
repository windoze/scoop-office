// Stable sheet IDs match xlsxSheetIds. Assign once so moving a tab will
// never redirect a stale write to a different sheet.
const key = (row, column) => row * 16384 + column;
function snapshot(model) {
  const valid = (n) => Number.isInteger(n) && n > 0 && n <= 4294967295;
  const reserved = new Set(model.sheets.map((s) => s.uid).filter(valid)),
    used = new Set();
  let next = 1;
  for (const sheet of model.sheets) {
    if (!valid(sheet.uid) || used.has(sheet.uid)) {
      while (reserved.has(next)) next++;
      sheet.uid = next++;
    }
    used.add(sheet.uid);
  }
  return structuredClone({
    date1904: !!model.date1904,
    styles: model.styles,
    active: model.active,
    sheets: model.sheets.map(({ uid, name, cells, merges, rules, rows, pivots }) => ({
      uid,
      name,
      cells,
      merges,
      rules,
      rows,
      pivots,
    })),
  });
}
function region({ sheet, range } = {}) {
  return (
    Number.isSafeInteger(sheet) &&
    sheet > 0 &&
    Array.isArray(range) &&
    range.length === 4 &&
    range.every(Number.isSafeInteger) &&
    range[0] >= 0 &&
    range[1] >= 0 &&
    range[2] >= range[0] &&
    range[3] >= range[1] &&
    range[2] < 1048576 &&
    range[3] < 16384
  );
}
function inside([r, c, y, x], a, b, d = a, e = b) {
  return a >= r && b >= c && d <= y && e <= x;
}
const covers = (scope, item) =>
  region(item) && (!scope || scope.some((g) => g.sheet === item.sheet && inside(g.range, ...item.range)));
function project(model, spec) {
  const sheet = model.sheets.find((s) => s.uid === spec.sheet);
  if (!sheet) return null;
  return sheet.cells
    .filter((c) => inside(spec.range, c.row, c.col))
    .map(({ row, col, kind, value, formula, style, spill, arrayRef }) => ({
      sheet: sheet.uid,
      row,
      column: col,
      kind,
      value,
      formula,
      style: style ?? 0,
      spill,
      arrayRef,
    }));
}
function delta(model, result, writes) {
  const areas = [];
  for (const page of model.sheets) {
    const ids = new Set(writes.filter((w) => w.sheet === page.uid).map((w) => key(w.row, w.column)));
    if (!ids.size) continue;
    const selected = (c) => ids.has(key(c.row, c.col));
    const before = page.cells.filter(selected);
    const byId = new Map(before.map((c) => [key(c.row, c.col), c]));
    const after = result.sheets
      .find((p) => p.uid === page.uid)
      .cells.filter(selected)
      .map((c) => {
        const original = byId.get(key(c.row, c.col));
        return { ...c, id: original?.id, changed: true };
      });
    areas.push({ page, ids, selected, before, after });
  }
  const replace = (side) => {
    for (const area of areas)
      area.page.cells = area.page.cells
        .filter((c) => !area.selected(c))
        .concat(area[side].map((c) => ({ ...c })));
  };
  return { areas, apply: () => replace("after"), undo: () => replace("before") };
}

// Every request is bound to an immutable baseline. Revalidate that baseline
// against the current workbook in Wasm, including formula input dependencies.
export function workbookConnections(doc, calc, blocked, publish) {
  let closed = false;
  const revision = () => doc.revision ?? 0,
    structure = () => doc.structure ?? 0;
  const frame = () => ({ book: snapshot(doc.model), structure: structure(), revision: revision() });
  function connect(
    source,
    { scope, document: entire = false, write = false, suggest = false, review = false } = {}
  ) {
    const actor = source?.actor;
    if (closed || blocked() || typeof actor !== "string" || !actor || actor === "local")
      throw Error("NoPermission");
    const grant = scope === undefined ? null : structuredClone(scope);
    if (!grant && entire !== true) throw Error("NoPermission");
    if (grant && (!Array.isArray(grant) || !grant.every(region))) throw Error("InvalidRange");
    let active = true,
      serial = 0,
      queue = Promise.resolve();
    const plans = new Map(),
      frames = new Map();
    const live = () => active && !closed;
    const receipt = (code, extra = {}) => ({ code, actor, revision: revision(), ...extra });
    const remember = () => {
      const value = frame();
      frames.set(value.revision, value);
      if (frames.size > 8) frames.delete(frames.keys().next().value);
      return value;
    };
    const read = (spec) => {
      if (!live()) return receipt("Disconnected");
      if (!covers(grant, spec)) return receipt("NoPermission");
      const current = remember(),
        cells = project(current.book, spec);
      return cells ? receipt("OK", { cells, structure: current.structure }) : receipt("MissingTarget");
    };
    const expired = (p) =>
      p.result?.code === "PendingReview" &&
      (revision() - p.base.revision > 256 || structure() !== p.base.structure);
    function status(n) {
      if (!live()) return receipt("Disconnected");
      const p = plans.get(n);
      if (!p) return receipt("UnknownProposal");
      if (expired(p)) p.result = receipt("Refresh", { request: n, reason: "HistoryExpired" });
      return structuredClone(p.result);
    }
    async function evaluate(p, mode) {
      const { writes, reads, base, request } = p;
      if (!live()) return receipt("Disconnected");
      if (blocked()) return receipt("Busy");
      if (!base || base.structure !== structure() || revision() - base.revision > 256)
        return receipt("HistoryExpired");
      if (
        !Array.isArray(writes) ||
        !writes.length ||
        writes.length > 50000 ||
        !Array.isArray(reads) ||
        reads.length > 50000
      )
        return receipt("InvalidRange");
      for (const w of writes) {
        if (
          !w ||
          typeof w !== "object" ||
          !Number.isSafeInteger(w.style ?? -1) ||
          typeof (w.value ?? "") !== "string" ||
          typeof (w.kind ?? "keep") !== "string"
        )
          return receipt("InvalidRange");
        if (!covers(grant, { sheet: w.sheet, range: [w.row, w.column, w.row, w.column] }))
          return receipt("NoPermission");
      }
      if (!reads.every((r) => covers(grant, r))) return receipt("NoPermission");
      const transaction = {
        before: base.book,
        structure: base.structure,
        writes,
        reads,
        scoped: !!grant,
        scope: grant ?? [],
      };
      const current = frame();
      let result;
      try {
        result = await calc(
          JSON.stringify({
            ...current.book,
            transaction,
            structure: current.structure,
            localMillis: Date.now() - new Date().getTimezoneOffset() * 60000,
          })
        );
      } catch {
        return receipt("CalculationFailed");
      }
      if (!live()) return receipt("Disconnected");
      if (blocked() || current.revision !== revision()) return receipt("Busy");
      if (result.code !== "OK") return receipt(result.code, { request });
      const change = delta(doc.model, result.result, writes);
      const excerpt = (which) =>
        change.areas.flatMap((a) =>
          a[which].map((c) => ({
            sheet: a.page.uid,
            row: c.row,
            column: c.col,
            value: c.value,
            kind: c.kind,
            formula: c.formula,
            style: c.style ?? 0,
          }))
        );
      const output = { request, before: excerpt("before"), after: excerpt("after") };
      if (mode === "preview") return receipt("Preview", output);
      if (mode === "suggest") return receipt("PendingReview", output);
      publish(change, mode === "accept");
      return receipt(mode === "accept" ? "Accepted" : "Applied", {
        ...output,
        reviewer: mode === "accept" ? "local" : undefined,
      });
    }
    function enqueue(fn) {
      const next = queue.then(fn);
      queue = next.catch(() => {});
      return next;
    }
    const send = (mode, request, base, writes, reads = []) => {
      const plan = structuredClone({ mode, request, base, writes, reads });
      return enqueue(async () => {
        if (!live()) return receipt("Disconnected");
        if (
          (mode === "submit" && !write) ||
          (mode === "suggest" && !suggest) ||
          (mode === "preview" && !suggest && !write)
        )
          return receipt("NoPermission");
        const signature = JSON.stringify(plan);
        if (mode !== "preview") {
          const known = plans.get(request);
          if (known)
            return signature === known.signature
              ? { ...status(request), replayed: true }
              : receipt("ReusedSequence");
          if (!Number.isSafeInteger(request) || request !== serial + 1)
            return receipt(request <= serial ? "ReceiptExpired" : "SequenceGap");
          if (plans.size >= 256) {
            const oldest = [...plans.keys()].find((n) => status(n).code !== "PendingReview");
            if (!oldest) return receipt("QueueFull");
            plans.delete(oldest);
          }
        }
        const p = { ...plan, base: frames.get(base), signature };
        const result = await evaluate(p, mode);
        if (mode !== "preview" && !["Busy", "Disconnected"].includes(result.code)) {
          p.result = result;
          plans.set(++serial, p);
          if (result.code !== "PendingReview") delete p.base;
        }
        return structuredClone(result);
      });
    };
    const decide = (n, approve) =>
      enqueue(async () => {
        if (!review) return receipt("NoPermission");
        const previous = status(n);
        if (previous.code !== "PendingReview") return previous;
        const p = plans.get(n);
        const result = approve
          ? await evaluate(p, "accept")
          : receipt("Rejected", { reviewer: "local", request: n });
        if (["Busy", "Disconnected"].includes(result.code)) return result;
        p.result = ["Accepted", "Rejected"].includes(result.code)
          ? result
          : receipt("Refresh", { request: n, reviewer: "local", reason: result.code });
        delete p.base;
        return structuredClone(p.result);
      });
    return Object.freeze({
      sheets: () =>
        live()
          ? remember()
              .book.sheets.filter((s) => !grant || grant.some((g) => g.sheet === s.uid))
              .map((s) => ({ uid: s.uid, name: s.name }))
          : [],
      read,
      status,
      preview: (base, writes, reads) => send("preview", 0, base, writes, reads),
      submit: (...args) => send("submit", ...args),
      suggest: (...args) => send("suggest", ...args),
      accept: (n) => decide(n, true),
      reject: (n) => decide(n, false),
      cancel() {
        active = false;
        frames.clear();
        plans.clear();
      },
    });
  }
  return {
    connect,
    close() {
      closed = true;
    },
  };
}
