import test from "node:test";
import assert from "node:assert/strict";
import { SlideSources, prepareDeck, timeline, styles } from "../app/web/web/presentation.mjs";

const agent = { actor: "reviewer", instance: "agent-1", origin: "service" };
function example() {
  const model = prepareDeck({
    slides: [
      { name: "A", notes: "", shapes: [{ text: "Hello", kind: "text" }] },
      { name: "B", notes: "", shapes: [] },
    ],
  });
  const session = new SlideSources(model);
  const bot = session.connect(agent, { write: true });
  return { model, session, bot, first: model.slides[0] };
}

test("Port receipts, moved targets, per-source undo and a clean combined save point", () => {
  const { model, session, bot, first } = example();
  const local = session.local(() => model.slides.reverse());
  const edit = {
    slide: first.uid,
    shape: first.shapes[0].uid,
    field: "text",
    value: "Reviewed",
    expected: "Hello",
  };
  assert.equal(bot.context(edit), "Hello");
  const result = bot.submit(1, 0, [edit]);
  assert(result.applied);
  assert.equal(result.changes[0].before, "Hello");
  assert.equal(result.changes[0].after, "Reviewed");
  assert(bot.submit(1, 0, [edit]).replayed);
  assert.equal(bot.submit(1, 0, [{ ...edit, value: "changed" }]).code, "ReusedSequence");
  assert.equal(bot.submit(2, 0, [edit]).code, "Overlap");
  assert.equal(model.slides[1].shapes[0].text, "Reviewed");
  assert(session.local(() => model.slides.reverse(), "undo", local));
  assert.equal(model.slides[0].shapes[0].text, "Reviewed");
  assert(bot.undo(2).applied);
  assert(!session.dirty);
  assert(bot.redo(3).applied);
  session.markSaved();
  assert(bot.undo(4).applied);
  assert(session.dirty);
  assert(bot.redo(5).applied);
  assert(!session.dirty);
  assert.equal(bot.around(1, 1).length, 2);
  assert.equal(bot.receipt(1).revision, result.revision);
  bot.close();
  assert.equal(bot.submit(6, 0, [edit]).code, "Disconnected");
});

test("Atomic slide edits reject missing targets, invalid effects and stale requests", () => {
  const { first, model, session, bot } = example();
  const read = session.connect({ actor: "observer", instance: "viewer" });
  const command = (field, value) => ({ slide: first.uid, field, value });
  const fx = {
    target: first.shapes[0].uid,
    duration: 700,
    delay: 20,
    trigger: "click",
    effect: "fade",
    exit: false,
  };
  const edits = [
    command("transition", { effect: "push", duration: 500, advance: 1000, direction: "u", click: true }),
    command("animations", [fx]),
    command("layout", "twoObj"),
    command("section", "{731E7589-B94A-4A07-B6E5-A361CAC186EA}"),
    command("sectionName", "Opening"),
    { field: "theme", value: styles[1] },
  ];
  assert.equal(read.submit(1, 0, edits).code, "NoPermission");
  assert.equal(
    bot.submit(1, 0, [...edits, { slide: 999, field: "name", value: "oops" }]).code,
    "MissingTarget"
  );
  assert.equal(bot.submit(1, 0, [command("animations", [{ ...fx, target: 999 }])]).code, "InvalidRange");
  assert(!session.dirty);
  const result = bot.submit(1, 0, edits);
  assert.equal(result.changes.length, 6);
  assert.equal(first.animations[0].duration, 700);
  assert.equal(model.theme.name, "海岸");
  session.local(() => {
    first.sectionName = "Edited";
  });
  assert.equal(bot.undo(2).code, "Overlap");
  assert.equal(first.sectionName, "Edited");
  assert.equal(first.transition.effect, "push");
  const snapshot = bot.snapshot();
  snapshot.document.slides[0].sectionName = "Overwritten";
  assert.equal(first.sectionName, "Edited");
});

test("Non-click groups and start times follow the previous animation", () => {
  const effects = ["with", "click", "after", "with"].map((trigger) => ({ trigger, duration: 300, delay: 50 }));
  assert.deepEqual(
    timeline({ animations: effects }).map((c) => [c.group, c.start]),
    [
      [0, 50],
      [1, 50],
      [1, 400],
      [1, 450],
    ]
  );
});

test("Do not orphan a peer's effect by undoing the creation of its target", () => {
  const { session, first, bot } = example();
  const shape = { uid: 789, text: "Review", kind: "text" };
  const insert = session.local(() => first.shapes.push(shape));
  const fx = { target: shape.uid, duration: 500, delay: 0, trigger: "after", effect: "zoom", exit: false };
  assert(bot.submit(1, insert.revision, [{ slide: first.uid, field: "animations", value: [fx] }]).applied);
  assert.equal(
    session.local(() => first.shapes.pop(), "undo", insert),
    undefined
  );
  assert.equal(first.shapes.at(-1), shape);
  assert(bot.undo(2).applied);
  assert(session.local(() => first.shapes.pop(), "undo", insert));
  assert(!session.dirty);
});

test("Per-object input preserves a peer's geometry and catches overlapping text", () => {
  const { first, session, bot } = example();
  const item = first.shapes[0];
  const scope = { page: first, target: item, keys: ["text"] };
  const event = session.local(() => (item.text = "Edited"), "change", undefined, scope);
  const patch = { slide: first.uid, shape: item.uid };
  assert.equal(bot.submit(1, 0, [{ ...patch, field: "text", value: "Peer" }]).code, "Overlap");
  assert(bot.submit(1, 0, [{ ...patch, field: "x", value: 80 }]).applied);
  assert(session.local(() => (item.text = "Hello"), "undo", event, scope));
  assert.equal(item.x, 80);
  assert(bot.undo(2).applied);
  assert(!session.dirty);
});

test("A section has one name and stays together when moving slides", () => {
  const model = prepareDeck({ slides: [1, 2, 3].map(() => ({ notes: "", shapes: [] })) });
  const session = new SlideSources(model);
  const port = session.connect(agent, { write: true });
  const [a, b, c] = model.slides.map((p) => p.uid);
  const rename = (slide) => ({ slide, field: "sectionName", value: "Part 1" });
  const group = [a, b].flatMap((slide) => [
    { slide, field: "section", value: "{731E7589-B94A-4A07-B6E5-A361CAC186EA}" },
    rename(slide),
  ]);
  assert(port.submit(1, 0, group).applied);
  assert.equal(port.submit(2, 1, [{ field: "order", value: [a, c, b] }]).code, "InvalidRange");
  assert.equal(port.submit(2, 1, [{ ...rename(a), value: "Part 2" }]).code, "InvalidRange");
  assert(port.submit(2, 1, [{ field: "order", value: [c, a, b] }]).applied);
  assert(port.undo(3).applied);
  assert(port.undo(4).applied);
  assert(!session.dirty);
});

test("Proposals require approval and retain source, reviewer and context", () => {
  const { first, session, bot } = example();
  const author = session.connect({ actor: "agent", instance: "suggestions" }, { suggest: true });
  const reviewer = session.connect({ actor: "editor", instance: "review" }, { write: true, review: true });
  const ops = [{ slide: first.uid, field: "notes", value: "Draft", expected: "" }];
  const reply = author.suggest(1, 0, ops);
  assert.equal(reply.code, "PendingReview");
  assert(!session.dirty);
  assert(author.suggest(1, 0, ops).replayed);
  assert.equal(author.submit(1, 0, ops).code, "NoPermission");
  const id = reply.proposal.id;
  assert.equal(bot.accept(1, id).code, "NoPermission");
  assert.equal(reviewer.pending()[0].changes[0].before, "");
  reply.proposal.operations[0].value = "Changed outside host";
  assert(bot.submit(1, 0, [{ slide: first.uid, field: "hidden", value: true }]).applied);
  const result = reviewer.accept(1, id);
  assert.equal(result.author.actor, "agent");
  assert.equal(result.source.actor, "editor");
  assert.equal(first.notes, "Draft");
  assert(reviewer.accept(1, id).replayed);
  assert.equal(reviewer.pending().length, 0);
  assert.equal(author.read(1).events[0].changes[0].after, "Draft");
  assert(reviewer.undo(2).applied);
  assert.equal(first.notes, "");
  const other = author.suggest(2, session.revision, ops).proposal;
  assert(bot.submit(2, session.revision, [{ ...ops[0], value: "Direct" }]).applied);
  assert.equal(reviewer.accept(3, other.id).code, "Overlap");
  assert.equal(author.suggestion(2).state, "Refresh");
  assert.equal(reviewer.outcome(other.id).state, "Refresh");
  assert.equal(reviewer.pending().length, 0);
  assert.equal(reviewer.reject(other.id).code, "Overlap");
  assert.equal(reviewer.accept(3, other.id).code, "Overlap");
  assert.equal(first.notes, "Direct");
  assert.equal(author.suggestion(2).revision, 3);
  author.close();
  assert.equal(author.read(0).code, "Disconnected");
});

test("A note proposal depends on source text but tolerates unrelated geometry", () => {
  const { session, first, bot } = example();
  const author = session.connect({ actor: "ai", instance: "draft" }, { suggest: true });
  const desk = session.connect({ actor: "me", instance: "review" }, { review: true, write: true });
  const body = { slide: first.uid, shape: first.shapes[0].uid, field: "text" };
  const note = { slide: first.uid, field: "notes", value: "本页预算为 10 万元。" };
  bot.submit(1, 0, [{ ...body, value: "预算 10 万元" }]);
  const id = author.suggest(1, 1, [note]).proposal.id;
  bot.submit(2, 1, [{ ...body, value: "预算 12 万元" }]);
  assert.equal(desk.accept(1, id).code, "PreconditionFailed");
  assert.equal(first.notes, "");
  assert.equal(author.suggestion(1).state, "Refresh");
  const other = author.suggest(2, 2, [{ ...note, value: "本页预算为 12 万元。" }]).proposal.id;
  bot.submit(3, 2, [{ ...body, field: "x", value: 15 }]);
  assert(desk.accept(1, other).applied);
  assert.equal(author.suggestion(2).state, "Accepted");
  assert.equal(author.outcome(other).reviewer.actor, "me");
  assert.equal(author.reviews().events.length, 2);
  const rejected = author.suggest(3, 4, [note]).proposal.id;
  assert.equal(desk.reject(rejected).code, "Rejected");
  assert.equal(author.suggestion(3).state, "Rejected");
  assert.equal(author.reviews(2).events.length, 1);
  assert.equal(session.revision, 4);
});
test("Pending at the history boundary and explicitly refreshable after eviction", () => {
  const { session, first, bot } = example();
  const proposer = session.connect({ actor: "service", instance: "new" }, { suggest: true });
  const desk = session.connect({ actor: "editor", instance: "review" }, { review: true, write: true });
  const id = proposer.suggest(1, 0, [{ slide: first.uid, field: "notes", value: "old" }]).proposal.id;
  for (let i = 1; i <= 257; i++) {
    if (i === 257) assert.equal(desk.pending().length, 1);
    assert(bot.submit(i, i - 1, [{ slide: first.uid, field: "name", value: String(i) }]).applied);
  }
  assert.equal(desk.pending().length, 0);
  assert.equal(proposer.outcome(id).state, "Refresh");
  assert.equal(desk.accept(1, id).code, "HistoryExpired");
  assert.equal(proposer.suggestion(1).code, "HistoryExpired");
});
test("Object creation, stable movement, dependent animation and atomic deletion", () => {
  const { first, bot } = example();
  const ref = { slide: first.uid, shape: 23, field: "shape" };
  const obj = { uid: 23, kind: "text", text: "Temp", x: 5, y: 3, width: 120, height: 60 };
  const effect = { target: 23, trigger: "click", effect: "fade", duration: 300, delay: 0, exit: false };
  const timeline = { slide: first.uid, field: "animations", value: [effect] };
  assert(bot.submit(1, 0, [{ ...ref, value: obj }, timeline]).applied);
  assert.equal(bot.submit(2, 1, [{ ...ref, value: null }]).code, "InvalidRange");
  assert.equal(first.shapes.length, 2);
  assert(bot.submit(2, 1, [{ slide: first.uid, field: "order", value: [23, first.shapes[0].uid] }]).applied);
  assert(
    bot.submit(3, 2, [
      { ...ref, value: null },
      { ...timeline, value: [] },
    ]).applied
  );
  assert.equal(first.shapes.length, 1);
  assert(bot.undo(4).applied);
  assert.equal(first.shapes[0].uid, 23);
  assert.equal(first.animations[0].target, 23);
  assert(bot.redo(5).applied);
  assert.equal(first.shapes.length, 1);
});
