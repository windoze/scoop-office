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
const keyOf = ({ slide, shape, field }) =>
  (slide ? "slide/" + slide + "/" : "") + (shape ? "shape/" + shape + "/" : "") + field;

export const defaultTransition = () => ({
  effect: "none",
  direction: "l",
  duration: 500,
  advance: -1,
  click: true,
});
export const styles = [
  {
    name: "Scoop",
    heading: "Arial",
    body: "Arial",
    colors: [
      "000000",
      "FFFFFF",
      "203444",
      "F2F5F6",
      "0A7365",
      "BD643F",
      "4866A3",
      "AA852D",
      "7064AA",
      "538EAA",
      "005EA0",
      "653988",
    ],
  },
  {
    name: "海岸",
    heading: "Georgia",
    body: "Arial",
    colors: [
      "143345",
      "F3FAFA",
      "245569",
      "D7EEEE",
      "087F89",
      "F18751",
      "2476AD",
      "72AC9D",
      "9472C0",
      "DCAF52",
      "006EC2",
      "603BA3",
    ],
  },
  {
    name: "夜幕",
    heading: "Arial",
    body: "Arial",
    colors: [
      "F4F6FF",
      "18213B",
      "D6DCF8",
      "283558",
      "80B9FF",
      "EE9C70",
      "4FCFBB",
      "F2CE83",
      "CFAEFF",
      "F69FAE",
      "89D7FF",
      "F1AEFF",
    ],
  },
  {
    name: "暖纸",
    heading: "Georgia",
    body: "Georgia",
    colors: [
      "472A20",
      "FFF7ED",
      "804024",
      "F4EAD8",
      "BA4728",
      "366D60",
      "DEA749",
      "8B938A",
      "906E96",
      "DE8246",
      "225A83",
      "813965",
    ],
  },
];
const counters = new WeakMap();
export function prepareDeck(doc) {
  doc.theme ??= copy(styles[0]);
  let next = counters.get(doc) || { slide: 256, shape: 2 };
  const reserve = (rows, key) => {
    const used = new Set();
    for (const item of rows) if (item.uid) next[key] = Math.max(next[key], item.uid + 1);
    for (const item of rows) {
      if (!item.uid || used.has(item.uid)) item.uid = next[key]++;
      used.add(item.uid);
    }
  };
  reserve(doc.slides, "slide");
  for (const s of doc.slides) {
    reserve(s.shapes, "shape");
    s.transition ??= defaultTransition();
    s.animations ??= [];
    s.section ??= "";
    s.sectionName ??= "";
    s.layout ??= "cust";
    s.layoutName ??= "";
  }
  counters.set(doc, next);
  return doc;
}
export function allocate(doc, key) {
  return counters.get(doc)[key]++;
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
  "align",
  "placeholder",
  "placeholderIndex",
  "formatted",
];
const rgb = (c) => typeof c === "string" && /^[a-f0-9]{6}$/i.test(c);
const ms = (n) => Number.isInteger(n) && n >= 0 && n <= 600000;
function valid(key, v, slide) {
  switch (key) {
    case "theme":
      return (
        v &&
        typeof v.name === "string" &&
        typeof v.heading === "string" &&
        typeof v.body === "string" &&
        Array.isArray(v.colors) &&
        v.colors.length === 12 &&
        v.colors.every(rgb)
      );
    case "transition":
      return (
        v &&
        ["none", "cut", "fade", "wipe", "push", "cover"].includes(v.effect) &&
        ["l", "r", "u", "d"].includes(v.direction) &&
        ms(v.duration) &&
        (v.advance === -1 || ms(v.advance)) &&
        typeof v.click === "boolean"
      );
    case "animations":
      return (
        Array.isArray(v) &&
        v.every(
          (f) =>
            f &&
            slide.shapes.some((s) => s.uid === f.target) &&
            ["click", "with", "after"].includes(f.trigger) &&
            ["appear", "fade", "fly", "wipe", "zoom"].includes(f.effect) &&
            ms(f.duration) &&
            f.duration > 0 &&
            ms(f.delay) &&
            typeof f.exit === "boolean"
        )
      );
    case "color":
    case "background":
      return rgb(v);
    case "fill":
    case "stroke":
      return v === "" || rgb(v);
    case "x":
    case "y":
    case "rotation":
      return Number.isFinite(v);
    case "size":
    case "width":
    case "height":
      return Number.isFinite(v) && v > 0 && v <= 1000000;
    case "hidden":
    case "bold":
    case "italic":
    case "underline":
    case "formatted":
      return typeof v === "boolean";
    case "placeholderIndex":
      return Number.isSafeInteger(v) && v >= 0;
    case "section":
      return v === "" || (typeof v === "string" && /^\{[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\}$/i.test(v));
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
// A PowerPoint section is a single contiguous run with one shared name.
// Check the proposed *whole* transaction before mutating any live object.
function validSections(doc, staged) {
  if (!staged.some(({ key, op }) => key === "order" || op.field === "section" || op.field === "sectionName"))
    return true;
  const patch = new Map(staged.map(({ key, op }) => [key, op.value]));
  const seen = new Map(),
    pages = new Map(doc.slides.map((p) => [p.uid, p]));
  let last = "";
  for (const uid of patch.get("order") ?? ids(doc.slides)) {
    const p = pages.get(uid),
      prefix = "slide/" + uid + "/";
    const id = (patch.get(prefix + "section") ?? p.section).toUpperCase();
    const name = patch.get(prefix + "sectionName") ?? p.sectionName;
    if ((!id && name) || (id && seen.has(id) && (last !== id || seen.get(id) !== name))) return false;
    if (id) seen.set(id, name);
    last = id;
  }
  return true;
}
function locate(doc, op) {
  if (!op || !Object.hasOwn(op, "field")) return;
  const p = doc.slides.find((s) => s.uid === op.slide);
  const s = p?.shapes.find((s) => s.uid === op.shape);
  const field = op.field;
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
  if (!(s ? editable : p ? metadata : ["theme"]).includes(field)) return;
  if (s && field === "text" && ["picture", "object", "line"].includes(s.kind)) return;
  const target = s || p || doc;
  return {
    get: () => target[field],
    check: (v) => valid(field, v, p),
    set: (v) => {
      target[field] = copy(v);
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

export class SlideSources {
  #pending = new Map();
  #log = [];
  #saved;
  #dirty = new Set();
  markSaved() {
    this.#saved = fields(this.#model);
    this.#dirty.clear();
  }
  get dirty() {
    return this.#dirty.size > 0;
  }
  #used = new Set();
  #model;
  #notify;
  #blocked;
  #serial = 0;
  constructor(model, notify = () => {}, blocked = () => false) {
    this.#model = prepareDeck(model);
    this.#notify = notify;
    this.#blocked = blocked;
    this.markSaved();
  }
  get revision() {
    return this.#serial;
  }
  #record(source, changes, intent, sequence, base, compensates = 0) {
    const event = { source, revision: ++this.#serial, base, sequence, changes, intent, compensates };
    for (const { target, after } of changes) {
      if (same(this.#saved.get(target), after)) this.#dirty.delete(target);
      else this.#dirty.add(target);
    }
    this.#log.push(event);
    if (this.#log.length > 256) this.#log.shift();
    return event;
  }
  #conflict(base, keys) {
    const through = new Map();
    for (const e of this.#log)
      if (e.revision > base) {
        if (!e.compensates || !through.delete(e.compensates)) through.set(e.revision, e);
      }
    return [...through.values()].find((e) => e.changes.some((c) => keys.some((k) => overlaps(c.target, k))))
      ?.revision;
  }
  #canReplay(previous) {
    if (
      previous.revision < this.revision - this.#log.length ||
      this.#conflict(
        previous.revision,
        previous.changes.map((c) => c.target)
      )
    )
      return false;
    // Removing an object on undo must not orphan a collaborator's effect.
    for (const change of previous.changes) {
      const order = /^slide\/(\d+)\/order$/.exec(change.target);
      if (!order || !Array.isArray(change.before)) continue;
      const page = this.#model.slides.find((p) => p.uid === Number(order[1]));
      if (!page) continue;
      const timeline = previous.changes.find((c) => c.target === "slide/" + page.uid + "/animations");
      if ((timeline ? timeline.before : page.animations)?.some((f) => !change.before.includes(f.target)))
        return false;
    }
    return true;
  }
  local(action, intent = "change", previous, scope) {
    if (previous && !this.#canReplay(previous)) return;
    const before = fields(this.#model, scope);
    action();
    const changes = delta(before, fields(this.#model, scope));
    if (!changes.length) return;
    return this.#record(
      { actor: "local", instance: "canvas", origin: "web" },
      changes,
      intent,
      0,
      this.revision,
      previous?.revision
    );
  }
  connect(source, { write = false, suggest = false, review = false } = {}) {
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
    const actor = copy(source),
      history = [],
      forward = [],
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
    const submit = (sequence, base, ops, intent = "change", previous, proposal) => {
      const fail = (code, extra = {}) => failure(code, { sequence, base, ...extra });
      if (!open) return fail("Disconnected");
      const proposing = intent === "suggest";
      if (this.#blocked() || (proposing ? !suggest : !write)) return fail("NoPermission");
      let signature;
      try {
        signature = copy([base, ops, intent, proposal?.id]);
      } catch {
        return fail("InvalidRange");
      }
      const priorSerial = proposing ? draftSerial : serial;
      if (!Number.isSafeInteger(sequence) || sequence < 1) return fail("SequenceGap");
      if (sequence <= priorSerial) {
        const prior = (proposing ? drafts : accepted).get(sequence);
        return !prior
          ? fail("ReceiptExpired")
          : same(prior.signature, signature)
            ? { ...copy(prior.result), replayed: true }
            : fail("ReusedSequence");
      }
      if (sequence !== priorSerial + 1) return fail("SequenceGap");
      if (!Number.isSafeInteger(base) || base < 0) return fail("InvalidRange");
      if (base > this.revision) return fail("FutureRevision");
      if (base < this.revision - this.#log.length) return fail("HistoryExpired");
      if (!Array.isArray(ops) || !ops.length) return fail("NoChange");
      const staged = [],
        keys = [];
      for (const op of ops) {
        const target = locate(this.#model, op);
        if (!target) return fail("MissingTarget");
        const key = keyOf(op),
          before = copy(target.get());
        const conflictRevision = this.#conflict(base, [key]);
        if (conflictRevision) return fail("Overlap", { target: key, before, conflictRevision });
        if (keys.includes(key) || (!(previous && op.value === undefined) && !target.check(op.value)))
          return fail("InvalidRange", { target: key, before });
        if (Object.hasOwn(op, "expected") && !same(op.expected, before))
          return fail("PreconditionFailed", { target: key, before });
        keys.push(key);
        if (!same(op.value, before)) staged.push({ target, key, op, before });
      }
      if (!staged.length) return fail("NoChange");
      if (!validSections(this.#model, staged)) return fail("InvalidRange", { target: "sections" });
      if (proposing) {
        if (this.#pending.size >= 256) return fail("QueueFull");
        const proposed = {
          id: crypto.randomUUID(),
          source: actor,
          base,
          operations: copy(ops),
          changes: staged.map(({ key, before, op }) => ({ target: key, before, after: copy(op.value) })),
        };
        this.#pending.set(proposed.id, proposed);
        const result = fail("PendingReview", { proposal: copy(proposed) });
        drafts.set(++draftSerial, { signature, result: copy(result) });
        drafts.delete(draftSerial - 256);
        return result;
      }
      for (const { target, op } of staged) target.set(op.value);
      const changes = staged.map(({ target, key, before }) => ({
        target: key,
        before,
        after: copy(target.get()),
      }));
      const event = this.#record(actor, changes, intent, ++serial, base, previous?.revision);
      if (proposal) {
        event.author = proposal.source;
        event.proposal = proposal.id;
        this.#pending.delete(proposal.id);
      }
      const stack = intent === "undo" ? forward : history;
      stack.push({
        revision: event.revision,
        ops: staged.map(({ op, before }) => ({ ...copy(op), value: before, expected: copy(op.value) })),
      });
      if (stack.length > 80) stack.shift();
      if (previous) (intent === "undo" ? history : forward).pop();
      else forward.length = 0;
      const result = { applied: true, code: "Applied", advice: "Done", ...copy(event) };
      accepted.set(serial, { signature, result: copy(result) });
      accepted.delete(serial - 256);
      this.#notify(copy(result));
      return result;
    };
    // Re-validate the original request against current content before approval.
    // The reviewer's undo stack owns the resulting commit.
    const decide = (id, n, approve) => {
      if (!open) return failure("Disconnected");
      if (!review || this.#blocked() || (approve && !write)) return failure("NoPermission");
      if (approve && n <= serial) {
        const prior = accepted.get(n)?.result;
        if (!prior) return failure("ReceiptExpired");
        return prior.proposal === id ? { ...copy(prior), replayed: true } : failure("ReusedSequence");
      }
      const proposal = this.#pending.get(id);
      if (!proposal) return failure("UnknownProposal");
      if (approve) return submit(n, proposal.base, proposal.operations, "accept", undefined, proposal);
      this.#pending.delete(id);
      return failure("Rejected", { proposal: id });
    };
    const replay = (n, stack, intent) => {
      if (n <= serial && accepted.get(n)?.result.intent === intent)
        return { ...copy(accepted.get(n).result), replayed: true };
      const top = stack.at(-1);
      return top ? submit(n, top.revision, top.ops, intent, top) : failure("NoHistory");
    };
    return {
      snapshot: () => (open ? { revision: this.revision, document: copy(this.#model) } : null),
      context: (op) => (open ? copy(locate(this.#model, op)?.get()) : null),
      around: (rev, radius = 2) =>
        open ? copy(this.#log.filter((e) => Math.abs(e.revision - rev) <= radius)) : [],
      receipt: (n) => (open ? copy(accepted.get(n)?.result) : null),
      read: (base) => {
        if (!open) return failure("Disconnected");
        if (!Number.isSafeInteger(base) || base < 0) return failure("InvalidRange");
        if (base > this.revision) return failure("FutureRevision");
        if (base < this.revision - this.#log.length) return failure("HistoryExpired");
        return { base, revision: this.revision, events: copy(this.#log.filter((e) => e.revision > base)) };
      },
      suggest: (n, base, ops) => submit(n, base, ops, "suggest"),
      suggestion: (n) => (open ? copy(drafts.get(n)?.result) : null),
      pending: () => (open && review ? copy([...this.#pending.values()]) : []),
      accept: (n, id) => decide(id, n, true),
      reject: (id) => decide(id, 0, false),
      submit: (n, base, ops) => submit(n, base, ops),
      undo: (n) => (open ? replay(n, history, "undo") : failure("Disconnected")),
      redo: (n) => (open ? replay(n, forward, "redo") : failure("Disconnected")),
      close: () => {
        open = false;
      },
    };
  }
}

// Presentation state belongs to the view. Replaying and leaving do not dirty a deck.
export function timeline(page) {
  let group = 0,
    start = 0,
    end = 0;
  return page.animations.map((f) => {
    if (f.trigger === "click") {
      group++;
      start = 0;
    } else if (f.trigger === "after") start = end;
    start += Math.max(0, f.delay);
    end = start + Math.max(1, f.duration);
    return { ...f, group, start, end };
  });
}
export function player(frame, canvas, current, advance) {
  let timer,
    animations = [],
    previous,
    group = 0,
    last = 0,
    deadline = 0,
    remaining = 0,
    paused = false;
  function cancel() {
    clearTimeout(timer);
    deadline = remaining = 0;
    paused = false;
    for (const anim of animations) anim.cancel();
    animations = [];
    previous?.remove();
    previous = undefined;
  }
  function animate(node, keyframes, duration, delay = 0) {
    const anim = node.animate(keyframes, {
      duration: Math.min(600000, Math.max(1, duration)),
      delay,
      fill: "both",
      easing: "ease-out",
    });
    animations.push(anim);
    return anim;
  }
  function draw(old, settled = false) {
    cancel();
    const page = current(),
      t = page.transition;
    const plan = timeline(page);
    last = plan.at(-1)?.group ?? 0;
    group = Math.min(group, last);
    const duration = group === 0 && !settled && !["none", "cut"].includes(t.effect) ? t.duration : 0;
    if (duration > 0) {
      const dir = t.direction;
      const x = dir === "l" ? 100 : dir === "r" ? -100 : 0,
        y = dir === "u" ? 100 : dir === "d" ? -100 : 0;
      if (old) {
        previous = old;
        frame.prepend(old);
        Object.assign(old.style, { position: "absolute", inset: 0, pointerEvents: "none" });
        if (t.effect === "push")
          animate(old, [{ translate: "0 0" }, { translate: -x + "% " + -y + "%" }], duration);
      }
      const from =
        t.effect === "wipe"
          ? {
              clipPath: {
                l: "inset(0 0 0 100%)",
                r: "inset(0 100% 0 0)",
                u: "inset(100% 0 0 0)",
                d: "inset(0 0 100% 0)",
              }[dir],
            }
          : ["cover", "push"].includes(t.effect)
            ? { translate: x + "% " + y + "%" }
            : { opacity: 0 };
      const a = animate(canvas, [from, { opacity: 1, clipPath: "inset(0)", translate: "0 0" }], duration);
      a.onfinish = () => old?.remove();
    }
    let wait = duration;
    for (const [i, item] of page.shapes.entries()) {
      const node = canvas.children[i];
      if (!node) continue;
      const effects = plan.filter((f) => f.target === item.uid);
      let visible = !effects.length || effects[0].exit;
      for (const f of effects) {
        if (f.group < group || (settled && f.group === group)) {
          visible = !f.exit;
          continue;
        }
        if (f.group !== group) continue;
        const delay = duration + f.start;
        wait = Math.max(wait, duration + f.end);
        const hide = {
          appear: { opacity: 0 },
          fade: { opacity: 0 },
          zoom: { scale: "0" },
          fly: { translate: -item.x - item.width + "px 0" },
          wipe: { clipPath: "inset(0 100% 0 0)" },
        }[f.effect] ?? { opacity: 0 };
        const normal = { opacity: 1, scale: "1", translate: "0px 0", clipPath: "inset(0)" };
        const hidden = { ...normal, ...hide };
        const first = f.exit ? normal : hidden,
          second = f.exit ? hidden : normal;
        const a = animate(
          node,
          [
            { ...first, visibility: "visible" },
            { ...second, visibility: f.exit ? "hidden" : "visible" },
          ],
          f.effect === "appear" ? 1 : f.duration,
          delay
        );
        a.effect.updateTiming({ fill: "forwards" });
      }
      node.style.visibility = visible ? "visible" : "hidden";
    }
    if (group === last && t.advance >= 0) {
      const ms = wait + Math.max(1, t.advance);
      deadline = performance.now() + ms;
      timer = setTimeout(advance, ms);
    }
  }
  return {
    pause(enabled) {
      if (enabled === paused) return;
      paused = enabled;
      for (const item of animations) if (item.playState !== "finished") enabled ? item.pause() : item.play();
      if (enabled) {
        clearTimeout(timer);
        if (deadline) remaining = Math.max(1, deadline - performance.now());
      } else if (remaining) {
        deadline = performance.now() + remaining;
        timer = setTimeout(advance, remaining);
      }
    },
    cancel,
    enter(old) {
      group = 0;
      draw(old);
    },
    update() {
      const resumePaused = paused;
      draw(null, true);
      if (resumePaused) this.pause(true);
    },
    get clickable() {
      return group < last || current().transition.click;
    },
    step(dir) {
      if (group + dir < 0 || group + dir > last) return false;
      group += dir;
      draw(null, dir < 0);
      return true;
    },
  };
}
