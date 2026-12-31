import { panelEdit } from "./panel-engine.mjs";
export { player, timeline } from "./slide-player.mjs";

// The host owns the document and binds each producer to a distinct port.
// No executable callbacks, DOM handles or original embedded parts cross the port.
const copy = structuredClone;
const same = (a, b) =>
  a === b ||
  (!!a &&
    !!b &&
    typeof a === "object" &&
    typeof b === "object" &&
    Array.isArray(a) === Array.isArray(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && same(a[k], b[k])));
const ids = (entries) => entries.map((item) => item.uid);
const overlaps = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
const structural = (op) => op?.field === "shape" || op?.field === "slide";
const keyOf = ({ slide, shape, field }) =>
  field === "slide"
    ? "slide/" + slide
    : field === "shape"
      ? "slide/" + slide + "/shape/" + shape
      : (slide ? "slide/" + slide + "/" : "") + (shape ? "shape/" + shape + "/" : "") + field;

export const defaultTransition = () => ({
  effect: "none",
  direction: "l",
  duration: 500,
  advance: -1,
  click: true,
});
export const { styles, layouts, layoutSlots, diagramLayouts } = panelEdit("presentation", {action:"styles"});
export const coverDeck = () => panelEdit("presentation", {action:"cover"});

// Media, imported object indexes and DOM identity stay with the host. Only
// the typed, editable projection crosses the synchronous Wasm boundary.
const run = data => panelEdit("presentation", data);
const controllers = new WeakMap();
const initialized = new WeakSet();
const dispose = new FinalizationRegistry(session => run({ action:"dispose", session }));

function projection(doc, page) {
  return {
    width: doc.width, height: doc.height, theme: doc.theme, templates:page ? [] : doc.templates, firstNumber:doc.firstNumber,
    slides: (page ? [page] : doc.slides).map(({ shapes, ...slide }) => ({
      ...slide, shapes: shapes.map(({ image, insertedImage, media, label, sourceSlide, paths, insets, ...shape }) => shape),
    })),
  };
}

export function withImportedMedia(next, before = []) {
  const existing = new Map(before.map(s => [s.uid,s]));
  return next.map(s => {
    const source = existing.get(s.uid);
    if (!source) return s;
    const result = {...s};
    for (const name of [...importFields, "clearPicture"])
      if (name in source && !(name in result)) result[name] = source[name];
    if (s.children) result.children = withImportedMedia(s.children,source.children);
    if (s.shapes) result.shapes = withImportedMedia(s.shapes,source.shapes);
    return result;
  });
}

export function prepareDeck(doc) {
  if (initialized.has(doc)) return doc;
  const ready = run({ action:"prepare", model: projection(doc) });
  doc.theme ??= ready.theme;
  doc.templates ??= ready.templates;
  doc.firstNumber ??= ready.firstNumber;
  doc.width ??= ready.width;
  doc.height ??= ready.height;
  for (const [i, page] of doc.slides.entries()) {
    const { shapes, ...props } = ready.slides[i];
    if (props.notesPage && page.notesPage)
      props.notesPage = withImportedMedia([props.notesPage],[page.notesPage])[0];
    Object.assign(page, props);
    for (const [j, item] of page.shapes.entries()) {
      const { children, visuals, ...attributes } = shapes[j];
      if (visuals && !item.visuals) item.visuals=visuals;
      Object.assign(item, attributes);
      if (children) item.children = withImportedMedia(children,item.children);
    }
  }
  initialized.add(doc);
  return doc;
}

export function allocate(doc, kind) {
  return controllers.get(doc)({ action:"allocate", kind }).uid;
}

export function planSlides(doc, page, command, options = {}) {
  return controllers.get(doc)({ action:"plan", page, command, ...options });
}

export function placeShape(doc, item, point) {
  return run({ action:"place", width:doc.width, height:doc.height,
    w:item.width, h:item.height, x:point.x, y:point.y });
}

const metadata = [
  "notes",
  "name",
  "hidden",
  "background",
  "section",
  "sectionName",
  "transition",
  "animations",
  "layout",
  "layoutName",
  "layoutId",
  "showMaster",
  "notesPage",
  "inheritBackground",
  "clearPicture",
];
const editable = [
  "text",
  "x",
  "y",
  "width",
  "height",
  "rotation",
  "font",
  "size",
  "bold",
  "italic",
  "underline",
  "color",
  "fill",
  "stroke",
  "lineStyle",
  "diagramLayout",
  "diagramColor",
  "diagramReverse",
  "align",
  "placeholder",
  "placeholderIndex",
  "formatted",
  "flipX",
  "flipY",
  "bullet",
  "hidden",
  "inherited",
  "table",
  "chart",
  "chartText",
  "children",
  "viewport",
  "paragraphs",
];
// Check wire types and browser-only import restrictions here. PresentationEdits
// validates colors, section continuity, timing and references on the final deck.
const timing = n => Number.isInteger(n) && n >= 0 && n <= 600000;
const publicKinds = ["text","shape","rectangle","ellipse","line","table","roundRect","rect","group","chart","smartArt"];
const importFields = ["pen","anchor","caps","adjustment","fillOpacity","visuals","image","insertedImage","media","label","sourceMember","sourceSlide","sourceTemplate","backgroundMedia","backgroundOpacity","paths","insets","id"];
const sameImport = (k, next, before) => importFields.includes(k) && before && same(next[k],before[k]);
function validShape(s, before, depth = 0) {
  if (!s || depth > 64 || !Number.isSafeInteger(s.uid) || s.uid < 2 || s.uid > 0xfffffffe ||
    (s.kind==="smartArt" && (!s.diagramLayout || typeof s.text!=="string")) ||
    !(publicKinds.includes(s.kind) || s.kind && s.kind === before?.kind) ||
    (s.kind === "group" && !(s.viewport && Array.isArray(s.children))) ||
    (s.kind === "chart" && !s.chart && before?.kind !== "chart") ||
    (s.name !== undefined && typeof s.name !== "string") ||
    (s.bullets !== undefined && typeof s.bullets !== "boolean")) return false;
  return Object.keys(s).every(k => ["uid","kind","name","bullets"].includes(k) ||
      (editable.includes(k) && wellFormed(k,s[k],before?.[k],depth)) || sameImport(k,s,before)) &&
    ["x","y","width","height"].every(k => wellFormed(k,s[k]) || (s[k] === 0 && before?.[k] === 0));
}
function validTemplate(t, before) {
  if (!t || !Number.isSafeInteger(t.uid) || !["master","layout","notesMaster","notes"].includes(t.kind) ||
    typeof t.name !== "string" || !wellFormed("children",t.shapes,before?.shapes)) return false;
  return Object.keys(t).every(k => ["uid","kind","name","parent","layout","background","showMaster","showNumber","shapes","clearPicture"].includes(k) ||
    sameImport(k,t,before));
}
function wellFormed(key, v, before, depth = 0) {
  switch (key) {
    case "diagramReverse": return typeof v==="boolean";
    case "diagramLayout": return diagramLayouts.some(item=>item.key===v);
    case "diagramColor": return v==="" || typeof v==="string" && /^[0-9a-fA-F]{6}$/.test(v);
    case "lineStyle":
      return !!v && Number.isFinite(v.width) && v.width>=0 && v.width<=1584 &&
        (!v.pattern || (Array.isArray(v.pattern) && v.pattern.length<=256 && v.pattern.every(n=>Number.isFinite(n)&&n>=0))) &&
        (!v.stops || (Array.isArray(v.stops) && v.stops.length<=256 && v.stops.every(s=>s && Number.isFinite(s.position)&&typeof s.color==="string"))) &&
        (!v.tile || (typeof v.tile==="string" && /^[0-9MhZv \-]+$/.test(v.tile) && v.tile.length<=6000));
    case "templates": case "children": {
      if (!Array.isArray(v)) return false;
      const byId = new Map((before || []).map(t => [t.uid,t]));
      return v.every(t => key === "templates" ?
        t?.kind !== "notes" && validTemplate(t,byId.get(t?.uid)) :
        validShape(t,byId.get(t?.uid),depth+1));
    }
    case "paragraphs": return Array.isArray(v) && v.every(p => Array.isArray(p?.runs) &&
      p.runs.every(r => typeof r?.text === "string" && r.style && typeof r.style === "object"));
    case "table": return Array.isArray(v?.cells) && Array.isArray(v.widths) && Array.isArray(v.heights) &&
      v.widths.length * v.heights.length === v.cells.length && v.cells.length > 0 &&
      v.cells.every(c => c && typeof c === "object" && (!c.paragraphs || wellFormed("paragraphs",c.paragraphs)));
    case "chart": return Array.isArray(v?.series) && v.series.length > 0 && typeof v.kind === "string" &&
      typeof v.title === "string" && v.series.every(s => Array.isArray(s?.values) && s.values.every(n=>typeof n==="string") &&
        Array.isArray(s.labels) && s.labels.every(n=>typeof n==="string"));
    case "notesPage": return v?.kind === "notes" && validTemplate(v,before);
    case "viewport": return !!v && ["x","y","width","height"].every(k=>Number.isFinite(v[k])) &&
      v.width >= 0 && v.height >= 0;
    case "theme":
      return v && ["name","heading","body"].every(k => typeof v[k] === "string") &&
        Array.isArray(v.colors) && v.colors.length === 12 && v.colors.every(c => typeof c === "string");
    case "transition":
      return v && typeof v.effect === "string" &&
        ["l","r","u","d","lu","ru","ld","rd"].includes(v.direction) && timing(v.duration) &&
        (v.advance === -1 || timing(v.advance)) && typeof v.click === "boolean";
    case "animations":
      return Array.isArray(v) && v.every(f => f && Number.isSafeInteger(f.target) &&
        typeof f.effect === "string" && typeof f.trigger === "string" &&
        timing(f.duration) && timing(f.delay) && typeof f.exit === "boolean");
    case "x": case "y": case "rotation":
      return Number.isFinite(v);
    case "size": case "width": case "height":
      return Number.isFinite(v) && v > 0;
    case "inheritBackground": case "inherited": case "clearPicture": case "showMaster":
    case "hidden": case "bold": case "italic": case "underline":
    case "formatted": case "flipX": case "flipY":
      return typeof v === "boolean";
    case "layoutId": case "placeholderIndex":
      return Number.isSafeInteger(v);
    default:
      return typeof v === "string";
  }
}

function fields(doc, scope) {
  // Most edits are a keystroke or gesture on one object. Avoid walking the
  // entire deck (and its media) on every input event.
  if (scope) {
    const { page, target, keys } = scope;
    const prefix = "slide/" + page.uid + "/" + (target === page ? "" : "shape/" + target.uid + "/");
    return new Map(keys.map((k) => [prefix + k, target[k]]));
  }
  const values = new Map([
    ["order", ids(doc.slides)],
    ["theme", doc.theme],
    ["templates", doc.templates],
  ]);
  for (const p of doc.slides) {
    const key = "slide/" + p.uid + "/";
    for (const field of metadata) values.set(key + field, p[field]);
    values.set(key + "order", ids(p.shapes));
    for (const shape of p.shapes)
      for (const field of editable) values.set(key + "shape/" + shape.uid + "/" + field, shape[field]);
  }
  return values;
}
function delta(before, after) {
  const changes = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    if (before.has(key) !== after.has(key) || !same(before.get(key), after.get(key)))
      changes.push({ target: key, before: copy(before.get(key)), after: copy(after.get(key)) });
  }
  return changes;
}
function structuralField(doc, op, page) {
  const shape = op.field === "shape",
    uid = shape ? op.shape : op.slide;
  if (
    (shape && !page) ||
    (!shape && op.shape != null) ||
    !Number.isSafeInteger(uid) ||
    uid < (shape ? 2 : 256) ||
    uid > 0xfffffffe
  )
    return;
  const items = shape ? page.shapes : doc.slides;
  const at = items.findIndex((v) => v.uid === uid);
  const checkShape = s => validShape(s);
  return {
    get: () => items.find((v) => v.uid === uid) ?? null,
    check(v) {
      if (v === null) return at >= 0 && (shape || items.length > 1);
      if (
        at >= 0 ||
        v?.uid !== uid ||
        (op.index !== undefined && (!Number.isSafeInteger(op.index) || op.index < 0 || op.index > items.length))
      )
        return false;
      if (shape) return checkShape(v);
      return (
        Array.isArray(v.shapes) &&
        v.shapes.every(checkShape) &&
        new Set(ids(v.shapes)).size === v.shapes.length &&
        Object.keys(v).every((k) => ["uid", "shapes", ...metadata].includes(k)) &&
        metadata.every((k) => v[k] === undefined || wellFormed(k, v[k]))
      );
    },
    set(v) {
      if (v === null)
        items.splice(
          items.findIndex((s) => s.uid === uid),
          1
        );
      else items.splice(op.index ?? items.length, 0, copy(v));
    },
  };
}
function locate(doc, op) {
  if (!op || !Object.hasOwn(op, "field")) return;
  const p = doc.slides.find((s) => s.uid === op.slide);
  const s = p?.shapes.find((s) => s.uid === op.shape);
  const field = op.field;
  if (structural(op)) return structuralField(doc, op, p);
  if ((op.shape != null && !s) || (op.slide != null && !p)) return;
  if (field === "order" && !s) {
    const list = p ? p.shapes : doc.slides;
    return {
      get: () => ids(list),
      check: (v) => Array.isArray(v) && same([...v].sort(), ids(list).sort()),
      set: (v) => {
        const byId = new Map(list.map((o) => [o.uid, o]));
        list.splice(0, list.length, ...v.map((id) => byId.get(id)));
      },
    };
  }
  if (!(s ? editable : p ? metadata : ["theme","templates"]).includes(field)) return;
  if (s && field === "text" && ["picture", "object", "line","group","chart"].includes(s.kind)) return;
  const target = s || p || doc;
  return {
    get: () => target[field],
    check: (v) => wellFormed(field, v, target[field]),
    set: (v) => {
      target[field] = copy(v);
      if (s?.inherited && ["x","y","width","height","rotation","flipX","flipY"].includes(field))
        s.inherited = false;
    },
  };
}

function advice(code) {
  switch (code) {
    case "Applied":
      return "Done";
    case "PendingReview":
    case "QueueFull":
      return "AwaitReview";
    case "Disconnected":
      return "Reconnect";
    case "SequenceGap":
      return "ResendMissing";
    case "FutureRevision":
    case "HistoryExpired":
    case "ReceiptExpired":
    case "PreconditionFailed":
    case "MissingTarget":
      return "Refresh";
    case "Rejected":
    case "NoPermission":
    case "Overlap":
      return "AskHuman";
    default:
      return "Revise";
  }
}

// Hold only detached view objects needed for replay. In particular, a shape
// that returns on undo must recover its import index or pasted image.
function objects(doc) {
  const result = new Map();
  for (const page of doc.slides) {
    result.set(page.uid, page);
    for (const shape of page.shapes) result.set(page.uid + "/" + shape.uid, shape);
  }
  return result;
}

// Derived data (range boundaries, chart TSV, resolved cells and inherited
// positions) comes from the same committed model that drives undo and save.
function applyDerived(doc, committed, ops) {
  if (!committed) return;
  const templates = ops.some(op => op.field === "templates");
  if (templates) doc.templates = withImportedMedia(committed.templates,doc.templates);
  const pages = new Map(committed.slides.map(p=>[p.uid,p]));
  for (const page of doc.slides) {
    const next = pages.get(page.uid);
    if (!next) continue;
    const edits = ops.filter(op=>op.slide === page.uid);
    if (!templates && !edits.length) continue;
    if (templates || edits.some(o=>o.field === "layoutId")) {
      for (const key of ["layout","layoutName","background"]) page[key] = next[key];
    }
    const shapes = new Map(next.shapes.map(s=>[s.uid,s]));
    for (const s of page.shapes) {
      const value = shapes.get(s.uid);
      if (!value) continue;
      if (templates && s.inherited)
        for (const k of ["x","y","width","height","rotation","flipX","flipY"]) s[k] = value[k];
      if (!edits.some(e=>e.shape === s.uid || e.field === "slide")) continue;
      if (value.children) s.children = withImportedMedia(value.children,s.children);
      for (const k of ["chartText","paragraphs","table","visuals"])
        if (value[k]) s[k] = value[k];
    }
  }
}

// Reconcile the committed inverse by stable id without replacing objects held
// by a selection or a text field. Optional wire properties stay optional.
function adopt(doc, merged, previous, detached) {
  const live = objects(doc);
  const keys = new Map(previous.changes.map(c => [c.target, c]));
  function sync(target, source, prefix, names) {
    for (const name of names) {
      const change = keys.get(prefix + name);
      if (!change) continue;
      if (change.before === undefined) delete target[name];
      else target[name] = source[name] ?? change.before;
    }
  }
  sync(doc, merged, "", ["theme"]);
  const templates = keys.get("templates");
  if (templates) doc.templates = copy(templates.before ?? []);
  const pages = merged.slides.map(page => {
    const p = live.get(page.uid);
    if (!p) return detached.get(page.uid);
    const key = "slide/" + page.uid + "/";
    sync(p, page, key, metadata);
    const shapes = page.shapes.map(shape => {
      const id = p.uid + "/" + shape.uid;
      const item = live.get(id);
      if (!item) return detached.get(id);
      const prefix = key + "shape/" + shape.uid + "/";
      sync(item, shape, prefix, editable);
      if (item.kind==="smartArt" && shape.visuals && ["text","diagramLayout","diagramColor","diagramReverse"].some(k=>keys.has(prefix+k)))
        item.visuals=shape.visuals;
      if (keys.has(prefix+"children")) item.children = copy(keys.get(prefix+"children").before);
      return item;
    });
    p.shapes.splice(0, p.shapes.length, ...shapes);
    return p;
  });
  doc.slides.splice(0, doc.slides.length, ...pages);
}

// Local input callbacks run synchronously. A rejected batch must leave the
// document untouched, including the arrays held by the canvas and outline.
function rollback(doc, scope) {
  if (scope) {
    const {target, keys} = scope;
    const prior = Object.fromEntries(keys.map(k => [k, target[k]]));
    return () => Object.assign(target, prior);
  }
  const pages = doc.slides.slice(), theme = doc.theme, templates = doc.templates;
  const entries = pages.map(page => ({
    page, values:{...page}, shapes:page.shapes.slice(), items:page.shapes.map(item => ({...item}))
  }));
  return () => {
    doc.theme = theme;
    doc.templates = templates;
    doc.slides.splice(0, doc.slides.length, ...pages);
    for (const {page, values, shapes, items} of entries) {
      Object.assign(page, values);
      page.shapes.splice(0, page.shapes.length, ...shapes);
      shapes.forEach((item, i) => Object.assign(item, items[i]));
    }
  };
}

export class SlideSources {
  #pending = new Map();
  #closed = false;
  #epoch = 0;
  #decisions = [];
  #outcomes = new Map();
  #reviewVersion = 0;
  #drafts = new Map();
  #listeners = new Set();
  #settle(p, result, state) {
    this.#pending.delete(p.id);
    this.#ids.delete(p.id);
    const row = {
      ...copy(result),
      proposal: p.id,
      state,
      author: copy(p.source),
      reviewer: copy(result.source ?? null),
      reviewVersion: ++this.#reviewVersion,
    };
    this.#outcomes.set(p.id, row);
    this.#decisions.push(row);
    if (this.#decisions.length > 256) this.#outcomes.delete(this.#decisions.shift().proposal);
    const draft = this.#drafts.get(p.id);
    if (draft) draft.result = { ...row, revision: draft.result.revision, decisionRevision: row.revision };
    this.#drafts.delete(p.id);
    for (const listener of this.#listeners) queueMicrotask(() => listener(row));
    return row;
  }
  #session = crypto.randomUUID();
  #ports = new Set();
  #ids = new Map();
  #detached = new Map();
  #log = [];
  #boundary;
  #tickets = new Map();
  #saved;
  #dirty = new Set();
  #used = new Set();
  #model;
  #notify;
  #blocked;
  #serial = 0;
  #canvas = 0;

  constructor(model, notify = () => {}, blocked = () => false) {
    this.#model = prepareDeck(model);
    this.#notify = notify;
    this.#blocked = blocked;
    this.#command({action:"open", model:projection(model)});
    controllers.set(model, data => this.#command(data));
    dispose.register(this, this.#session, this);
    this.markSaved();
  }
  #command(data) {
    return run({...data, session:this.#session});
  }
  close() {
    if (this.#closed) return;
    this.revoke();
    this.#closed = true;
    this.#command({action:"dispose"});
    controllers.delete(this.#model);
    dispose.unregister(this);
  }
  revoke() {
    for (const close of this.#ports) close();
    this.#epoch++;
    this.#used.clear();
    this.#listeners.clear();
  }
  #review(result, proposal, receipt) {
    for (const decision of result.decisions || []) {
      if (proposal && this.#ids.get(proposal.id) === decision.id) {
        this.#settle(proposal, receipt, decision.state);
        continue;
      }
      for (const [key, id] of this.#ids) {
        if (id !== decision.id) continue;
        const code = decision.code;
        this.#settle(this.#pending.get(key), {
          code, revision:this.revision, applied:false, advice:advice(code),
        }, decision.state);
        break;
      }
    }
  }
  markSaved() {
    this.#saved = fields(this.#model);
    this.#dirty.clear();
  }
  get dirty() {
    return this.#dirty.size > 0;
  }
  get revision() {
    return this.#serial;
  }
  #record(source, changes, intent, sequence, result, originals) {
    const {revision, base, compensates} = result;
    this.#serial = revision;
    const event = { source, revision, base, sequence, changes, intent, compensates };
    for (const { target, after } of changes) {
      if (same(this.#saved.get(target), after)) this.#dirty.delete(target);
      else this.#dirty.add(target);
    }
    if (originals) {
      for (const key of objects(this.#model).keys()) originals.delete(key);
      if (originals.size) this.#detached.set(revision, originals);
    }
    this.#log.push(event);
    if (this.#log.length > 256) {
      // An inverse based exactly on oldestBase is still valid. Its event
      // has just left read(), but replay still needs its host object identity.
      this.#detached.delete(this.#boundary?.revision);
      this.#tickets.delete(this.#boundary?.revision);
      this.#boundary = this.#log.shift();
    }
    return event;
  }
  #replay(result) {
    const previous = this.#log.find(e => e.revision === result.compensates) ?? this.#boundary;
    adopt(this.#model, result.model, previous, this.#detached.get(result.compensates));
  }
  local(action, intent = "change", previous, scope) {
    if (this.#closed || this.#blocked()) return;
    // A shape-array replacement is structural, even if it came from patch().
    if (scope?.keys?.includes("shapes")) scope = undefined;
    const before = fields(this.#model, scope);
    const originals = scope ? undefined : objects(this.#model);
    const data = {port:"canvas", sequence:this.#canvas + 1, base:this.revision};
    let result;
    if (previous) {
      result = this.#command({...data, action:intent, expected:previous.revision});
      if (result.code !== "Applied") return;
      this.#replay(result);
    } else {
      const restore = rollback(this.#model, scope);
      try {
        action();
        result = this.#command({...data, action:"submit", single:!!scope,
          model:projection(this.#model, scope?.page)});
      } finally {
        if (result?.code !== "Applied") restore();
      }
      if (result.code !== "Applied") return;
    }
    this.#canvas++;
    const changes = delta(before, fields(this.#model, scope));
    const event = this.#record({ actor:"local", instance:"canvas", origin:"web" },
      changes, intent, 0, result, originals);
    this.#review(result);
    return event;
  }
  connect(source, { write = false, suggest = false, review = false, scope, onReview } = {}) {
    if (this.#closed || this.#blocked()) throw Error("Disconnected");
    const epoch = this.#epoch,
      live = () => open && !this.#closed && epoch === this.#epoch;
    const allowed =
      scope === undefined ? null : new Set(scope.map((x) => (typeof x === "string" ? x : keyOf(x))));
    const permits = (k) => !allowed || [...allowed].some((p) => p === k || k.startsWith(p + "/"));
    const restrict = (events) =>
      allowed
        ? events.flatMap((event) => {
            const changes = event.changes.filter((c) => permits(c.target));
            return changes.length ? [{ ...event, changes }] : [];
          })
        : events;
    if (
      typeof source?.actor !== "string" ||
      typeof source?.instance !== "string" ||
      !source.actor ||
      !source.instance
    )
      throw Error("Missing actor or instance");
    const name = JSON.stringify([source.actor, source.instance]);
    if (this.#used.has(name)) throw Error("Instance in use");
    this.#used.add(name);
    const port = crypto.randomUUID();
    const actor = copy(source),
      accepted = new Map();
    const drafts = new Map();
    let serial = 0,
      draftSerial = 0,
      open = true;
    const failure = (code, extra = {}) => ({
      applied: false,
      revision: this.revision,
      code,
      advice: advice(code),
      ...extra,
    });
    const owns = (p) => p.source.instance === actor.instance && p.source.actor === actor.actor;
    const observe = (e) =>
      live() &&
      ((review && !allowed) || (e.author.instance === actor.instance && e.author.actor === actor.actor));
    const receive = (e) => {
      if (observe(e)) onReview(copy(e));
    };
    this.#command({action:"connect", port, source:{ actor:actor.actor, kind:actor.kind || "" },
      write:!!write, suggest:!!suggest, review:!!review});
    if (onReview) this.#listeners.add(receive);
    let ownsTicket = false;
    const close = () => {
      if (!open) return;
      open = false;
      this.#listeners.delete(receive);
      this.#ports.delete(close);
      // An accepted proposal remains undoable from the workspace after its
      // reviewer disconnects. The public producer loses all access immediately.
      this.#review(this.#command({action: ownsTicket ? "cancel" : "close", port}));
    };
    this.#ports.add(close);
    const submit = (sequence, base, ops, intent = "change", reads = [], proposal, workspaceTicket) => {
      const fail = (code, extra = {}) => failure(code, { sequence, base, ...extra });
      if (this.#closed || (!live() && !workspaceTicket)) return fail("Disconnected");
      const proposing = intent === "suggest";
      const replay = intent === "undo" || intent === "redo";
      if (this.#blocked() || (proposing ? !suggest : !write)) return fail("NoPermission");
      let signature;
      try {
        signature = copy([base, ops, intent, proposal?.id, reads]);
      } catch {
        return fail("InvalidRange");
      }
      const priorSerial = proposing ? draftSerial : serial;
      if (!Number.isSafeInteger(sequence) || sequence < 1) return fail("SequenceGap");
      if (sequence <= priorSerial) {
        const prior = (proposing ? drafts : accepted).get(sequence);
        return !prior ? fail("ReceiptExpired")
          : same(prior.signature, signature) ? { ...copy(prior.result), replayed:true }
          : fail("ReusedSequence");
      }
      if (sequence !== priorSerial + 1) return fail("SequenceGap");
      const request = {
        action: intent === "change" ? "submit" : intent, port, sequence, base,
        id: proposal && this.#ids.get(proposal.id), expected: workspaceTicket?.revision,
      };
      const model = this.#model;
      const staged = [], dependencies = [];
      let mismatch;
      if (!replay && !proposal) {
        if (!Number.isSafeInteger(base) || base < 0) return fail("InvalidRange");
        if (base > this.revision) return fail("FutureRevision");
        if (base < this.revision - this.#log.length) return fail("HistoryExpired");
        if (!Array.isArray(ops) || !ops.length) return fail("NoChange");
        if (!Array.isArray(reads) || reads.length > 4096 || ops.length > 4096) return fail("InvalidRange");
        dependencies.push(...copy(reads));
        if (proposing) for (const op of ops) {
          if (op?.field !== "notes") continue;
          const page = model.slides.find(p => p.uid === op.slide);
          for (const s of page?.shapes || []) {
            if (!["line","picture","object"].includes(s.kind) && typeof s.text === "string")
              dependencies.push({slide:page.uid, shape:s.uid, field:"text", expected:s.text});
          }
        }
        for (const dep of dependencies) {
          if (!dep?.field || !permits(keyOf(dep))) return fail("NoPermission");
          const target = locate(model, dep);
          if (!target || (Object.hasOwn(dep,"expected") && !same(dep.expected,target.get())))
            return fail("PreconditionFailed", {target:keyOf(dep), dependency:true});
          dep.expected = copy(target.get());
        }
        request.reads = dependencies.map(keyOf);
        request.checks = [];
        const single = ops.every(op => op?.slide && op.slide === ops[0].slide && op.field !== "slide");
        const page = single && model.slides.find(p => p.uid === ops[0].slide);
        request.single = !!page;
        const candidate = projection(model, page || undefined);
        for (const op of ops) {
          if (!op || !permits(keyOf(op))) return fail("NoPermission");
          const target = locate(model, op);
          if (!target) return fail("MissingTarget");
          const key = keyOf(op), before = copy(target.get());
          const edit = locate(candidate, op);
          if (!edit || request.checks.some(k => overlaps(k,key)) || !edit.check(op.value))
            return fail("InvalidRange", {target:key, before});
          request.checks.push(key);
          if (Object.hasOwn(op,"expected") && !same(op.expected,before))
            mismatch = {target:key, before};
          if (same(before, op.value)) continue;
          edit.set(op.value);
          staged.push({target:key, before, after:copy(op.value)});
        }
        if (ops.some(structural) && !candidate.slides.some(p => !p.hidden) &&
            (!page || !model.slides.some(p => p !== page && !p.hidden)))
          return fail("InvalidRange");
        request.mismatch = !!mismatch;
        request.model = candidate;
        request.echo = ops.some(op => ["shape","slide","templates","children","layoutId","chart","table","paragraphs","diagramLayout","diagramColor","diagramReverse"].includes(op.field) ||
          op.field === "text" && model.slides.find(p=>p.uid===op.slide)?.shapes.some(s=>
            s.uid===op.shape && (s.paragraphs || s.kind==="table" || s.kind==="smartArt")));
      }
      let result;
      try {
        result = this.#command(request);
      } catch {
        return fail("InvalidRange");
      }
      if (result.code === "PendingReview") {
        const proposed = {
          id:crypto.randomUUID(), source:actor, base,
          operations:copy(ops), dependencies, changes:staged
        };
        this.#ids.set(proposed.id, result.id);
        this.#pending.set(proposed.id, proposed);
        const reply = fail("PendingReview", {proposal:copy(proposed)});
        drafts.set(++draftSerial, {signature, result:copy(reply)});
        this.#drafts.set(proposed.id, drafts.get(draftSerial));
        drafts.delete(draftSerial - 256);
        return reply;
      }
      if (result.code !== "Applied") {
        if (mismatch && result.code === "NoChange") return fail("PreconditionFailed", mismatch);
        const conflict = result.conflictRevision && this.#log.find(e => e.revision === result.conflictRevision);
        const key = conflict?.changes.find(c => ops?.some(op => overlaps(keyOf(op), c.target)))?.target;
        const target = key && ops.find(op => overlaps(keyOf(op), key));
        const reply = fail(result.code, {
          ...(conflict && {conflictRevision:conflict.revision}),
          ...(target && {target:keyOf(target), before:copy(locate(model,target)?.get())}),
        });
        this.#review(result, proposal, {...reply, source:actor});
        return reply;
      }
      const original = fields(model), originals = objects(model);
      if (replay) this.#replay(result);
      else {
        for (const op of ops) locate(model, op).set(op.value);
        applyDerived(model, result.model, ops);
        if (ops.some(structural)) {
          // Newly inserted pages may omit optional metadata.
          for (const p of model.slides) {
            p.transition ??= defaultTransition();
            p.animations ??= [];
            p.section ??= "";
            p.sectionName ??= "";
            p.layout ??= "cust";
            p.layoutName ??= "";
          }
        }
      }
      const event = this.#record(actor, delta(original,fields(model)), intent, ++serial, result, originals);
      if (proposal) {
        event.author = proposal.source;
        event.proposal = proposal.id;
      }
      const reply = { applied:true, code:"Applied", advice:"Done", ...copy(event) };
      this.#review(result, proposal, reply);
      accepted.set(serial, {signature, result:copy(reply)});
      accepted.delete(serial - 256);
      const ticket = proposal ? {} : this.#tickets.get(event.compensates);
      if (ticket) {
        ownsTicket = true;
        ticket.undone = intent === "undo";
        ticket.revision = event.revision;
        ticket.run = redo => ticket.undone === redo &&
          submit(serial + 1, undefined, undefined, redo ? "redo" : "undo", [], undefined, ticket).applied;
        this.#tickets.set(event.revision, ticket);
      }
      this.#notify(copy(reply), ticket, !!workspaceTicket);
      return reply;
    };
    const decide = (id, n, approve) => {
      if (!live()) return failure("Disconnected");
      if (!review || this.#blocked() || (approve && !write)) return failure("NoPermission");
      if (approve && n <= serial) {
        const prior = accepted.get(n)?.result;
        if (!prior) return failure("ReceiptExpired");
        return prior.proposal === id ? {...copy(prior), replayed:true} : failure("ReusedSequence");
      }
      const proposal = this.#pending.get(id);
      if (!proposal)
        return this.#outcomes.get(id)?.state === "Refresh"
          ? failure(this.#outcomes.get(id).code) : failure("UnknownProposal");
      if (![...proposal.operations, ...proposal.dependencies].every(op => permits(keyOf(op))))
        return failure("NoPermission");
      if (approve) return submit(n, proposal.base, proposal.operations, "accept", proposal.dependencies, proposal);
      const result = this.#command({action:"reject", port, id:this.#ids.get(id)});
      const reply = failure(result.code,{source:actor});
      this.#review(result,proposal,reply);
      return copy(this.#outcomes.get(id) ?? reply);
    };
    return {
      get nextSequence() {
        return serial + 1;
      },
      snapshot: () =>
        !live()
          ? null
          : allowed
            ? { revision: this.revision, fields: copy([...fields(this.#model)].filter(([k]) => permits(k))) }
            : { revision: this.revision, document: copy(this.#model) },
      outcome: (id) => {
        if (!live()) return null;
        const p = this.#pending.get(id),
          d = this.#outcomes.get(id);
        if (p && (owns(p) || (review && !allowed))) return { state: "PendingReview", proposal: id };
        return d && observe(d) ? copy(d) : null;
      },
      reviews: (after = 0) =>
        !live()
          ? failure("Disconnected")
          : after < this.#reviewVersion - this.#decisions.length
            ? failure("HistoryExpired")
            : {
                reviewVersion: this.#reviewVersion,
                events: copy(this.#decisions.filter((row) => row.reviewVersion > after && observe(row))),
              },
      context: (op) => (live() && op && permits(keyOf(op)) ? copy(locate(this.#model, op)?.get()) : null),
      around: (rev, radius = 2) =>
        live() ? copy(restrict(this.#log.filter((e) => Math.abs(e.revision - rev) <= radius))) : [],
      receipt: (n) => (live() ? copy(accepted.get(n)?.result) : null),
      read: (base) => {
        if (!live()) return failure("Disconnected");
        if (!Number.isSafeInteger(base) || base < 0) return failure("InvalidRange");
        if (base > this.revision) return failure("FutureRevision");
        if (base < this.revision - this.#log.length) return failure("HistoryExpired");
        return {
          base,
          revision: this.revision,
          events: copy(restrict(this.#log.filter((e) => e.revision > base))),
        };
      },
      suggest: (n, base, ops, reads) => submit(n, base, ops, "suggest", reads),
      suggestion: (n) => (live() ? copy(drafts.get(n)?.result) : null),
      pending: () =>
        live() && review
          ? copy(
              [...this.#pending.values()].filter((p) =>
                [...p.operations, ...p.dependencies].every((op) => permits(keyOf(op)))
              )
            )
          : [],
      accept: (n, id) => decide(id, n, true),
      reject: (id) => decide(id, 0, false),
      submit: (n, base, ops, reads) => submit(n, base, ops, "change", reads),
      undo: n => submit(n, undefined, undefined, "undo"),
      redo: n => submit(n, undefined, undefined, "redo"),
      close,
    };
  }
}
