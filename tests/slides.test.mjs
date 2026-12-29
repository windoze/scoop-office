import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { webModule } from "./web-module.mjs";
const { SlideSources, prepareDeck, timeline, styles, planSlides, placeShape, allocate } = await webModule("presentation.mjs");

const vector = JSON.parse(await readFile(new URL("../app/native/tests/slides/transactions.json", import.meta.url), "utf8"));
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
  for (let i = 1; i <= vector.history.expired; i++) {
    if (i === vector.history.retained + 1) assert.equal(desk.pending().length, 1);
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

test("Shared drag vectors keep sections, ids and animated shapes together through replay", () => {
  const {pages, sections, title, notes, shape, effect} = vector;
  for (const {from, target, after, order, section} of vector.moves) {
    const doc = { slides: pages.map((uid,i) => ({
      uid, notes, section:sections[i >> 1], sectionName:String(i >> 1),
      shapes:[{uid:shape, kind:"text", text:title}],
      animations:[{target:shape, effect, duration:500, delay:0, trigger:"click", exit:false}],
    }))};
    const session = new SlideSources(doc);
    const moved = doc.slides[from];
    const plan = planSlides(doc, from, "move", {target, after});
    const revision = session.local(() => {
      const objects = new Map(doc.slides.map(page => [page.uid, page]));
      doc.slides.splice(0, doc.slides.length, ...plan.map(p => Object.assign(objects.get(p.uid), p)));
    });
    assert.deepEqual(doc.slides.map(p => p.uid), order);
    assert.equal(moved.section, sections[section]);
    assert.equal(moved.notes, notes);
    assert.equal(moved.animations[0].target, shape);
    const undo = session.local(undefined, "undo", revision);
    assert(!session.dirty);
    assert.equal(doc.slides[from], moved);
    assert(session.local(undefined, "redo", undo));
    const next = planSlides(doc, doc.slides.indexOf(moved), "remove", {ids:[shape]});
    const removed = session.local(() => Object.assign(moved, next));
    assert.equal(moved.animations.length, 0);
    assert(session.local(undefined, "undo", removed));
    assert.equal(moved.shapes[0].text, title);
    assert.equal(moved.animations[0].target, shape);
    session.close();
  }
});

test("Shared approved edit has one inverse for the Web reviewer and workspace even after disconnect", () => {
  const {author, reviewer, notes, title, shape} = vector;
  const model = {slides:[{shapes:[{uid:shape, text:title}]}]};
  let ticket;
  const session = new SlideSources(model, (_event, item) => { ticket = item; });
  const writer = session.connect({actor:author, instance:"writer"}, {suggest:true});
  const desk = session.connect({actor:reviewer, instance:"reviewer"}, {write:true,review:true});
  const slide = model.slides[0].uid;
  const pending = writer.suggest(1, 0, [{slide,field:"notes",value:notes}]).proposal;
  const result = desk.accept(1, pending.id);
  assert.equal(result.author.actor, author);
  assert.equal(result.source.actor, reviewer);
  assert.equal(writer.suggestion(1).state, "Accepted");
  assert(ticket.run(false));
  assert.equal(desk.undo(3).code, "NoHistory");
  assert(desk.redo(3).applied);
  assert.equal(model.slides[0].notes, notes);
  desk.close();
  assert.equal(desk.undo(4).code, "Disconnected");
  assert(ticket.run(false));
  assert(!session.dirty);
  assert(ticket.run(true));
  assert.equal(model.slides[0].notes, notes);
  session.close();
});

test("An inverse at oldestBase restores the detached host object, one event later it expires", () => {
  for (const length of [vector.history.retained,vector.history.expired]) {
    const {model, first, session, bot} = example();
    const item = first.shapes[0];
    const removed = session.local(() => first.shapes.pop());
    for (let i = 1; i <= length; i++) {
      assert(bot.submit(i, session.revision, [{slide:model.slides[1].uid, field:"name", value:String(i)}]).applied);
    }
    const result = session.local(undefined, "undo", removed);
    if (length === vector.history.retained) {
      assert(result);
      assert.equal(first.shapes[0], item);
    } else {
      assert.equal(result, undefined);
      assert.equal(first.shapes.length, 0);
    }
    session.close();
  }
});

test("Identity repair, import restrictions, shape placement and scoped dependencies", () => {
  const doc = {slides:[
    {shapes:[{}, {uid:2}, {uid:2}], animations:[{target:3}, {target:2}]},
    {uid:256, shapes:[]}
  ]};
  const session = new SlideSources(doc);
  const page = doc.slides[0];
  assert.deepEqual(doc.slides.map(p => p.uid), [257,256]);
  assert.deepEqual(page.shapes.map(s => s.uid), [3,2,4]);
  assert.deepEqual(page.animations.map(f => f.target), [2]);
  assert.equal(allocate(doc,"shape"),5);
  assert.deepEqual(placeShape(doc,{width:1000,height:50},{x:4,y:538}),{x:-20,y:490});
  const src = session.connect(agent, {write:true});
  const ref = {slide:page.uid,shape:21,field:"shape"};
  const obj = {uid:21,kind:"text",x:1,y:2,width:30,height:45};
  for (const illegal of [{kind:"picture"}, {media:0}, {insertedImage:"data:image/png;base64,Zg=="}, {embedded:{}}]) {
    assert.equal(src.submit(1,0,[{...ref,value:{...obj,...illegal}}]).code,"InvalidRange");
  }
  const writer = session.connect({actor:"writer",instance:"draft"},{suggest:true});
  const review = session.connect({actor:"desk",instance:"reviewer"},{review:true,write:true});
  const read = {slide:page.uid,shape:2,field:"x",expected:0};
  const draft = writer.suggest(1,0,[{slide:256,field:"name",value:"Review"}],[read]).proposal;
  assert(src.submit(1,0,[{...read,value:20}]).applied);
  assert.equal(review.accept(1,draft.id).code,"PreconditionFailed");
  assert.equal(writer.outcome(draft.id).state,"Refresh");
  assert.equal(doc.slides[1].name,"");
  session.close();
});

test("Independent axes, interleaved compensations and animation approval are rechecked", () => {
  const {session,first,bot} = example();
  const ref = {slide:first.uid,shape:first.shapes[0].uid};
  const peer = session.connect({actor:"designer",instance:"designer"}, {write:true,review:true});
  const writer = session.connect({actor:"writer",instance:"task"}, {suggest:true});
  assert(bot.submit(1,0,[{...ref,field:"x",value:2}]).applied);
  assert(peer.submit(1,0,[{...ref,field:"y",value:3}]).applied);
  assert(bot.undo(2).applied);
  assert.equal(first.shapes[0].y,3);
  assert(bot.submit(3,0,[{...ref,field:"x",value:4}]).applied);
  const draft = writer.suggest(1,session.revision,[{...ref,field:"shape",value:null}]).proposal;
  const timeline = [{target:ref.shape,trigger:"click",effect:"fade",duration:500,delay:0,exit:false}];
  assert(peer.submit(2,session.revision,[{slide:first.uid,field:"animations",value:timeline}]).applied);
  assert.equal(peer.accept(3,draft.id).code,"InvalidRange");
  assert.equal(writer.suggestion(1).state,"Refresh");
  assert.equal(peer.pending().length,0);
  assert.equal(first.shapes.length,1);
  session.close();
});

test("A remote slide editor can retain rich text and update derived chart and table data", () => {
  const {model,session,first,bot} = example();
  const page = first.uid;
  const entry = first.shapes[0];
  const runs = [{text:"He",style:{font:"Arial",bold:true}}, {text:"llo",style:{font:"Arial",italic:true}}];
  const shared = {slide:page,shape:entry.uid};
  assert(bot.submit(1,0,[{...shared,field:"paragraphs",value:[{runs}]}]).applied);
  assert(bot.submit(2,1,[{...shared,field:"text",value:"Heyllo"}]).applied);
  assert.equal(entry.paragraphs[0].runs.map(r=>r.text).join(""), "Heyllo");
  assert(entry.paragraphs[0].runs[0].style.bold);
  assert(entry.paragraphs[0].runs.at(-1).style.italic);
  const chart = planSlides(model,0,"chartNew");
  const table = {uid:2003,kind:"table",text:"A\tB\n1\t2",x:22,y:20,width:210,height:80};
  assert(bot.submit(3,2,[
    {slide:page,shape:2002,field:"shape",value:{...chart,uid:2002}},
    {slide:page,shape:2003,field:"shape",value:table},
  ]).applied);
  const edited = structuredClone(chart.chart);
  edited.series[0].values[0] = "151";
  const cells = planSlides(model,0,"cell",{shape:2,mode:"merge",row:0,column:0,rows:1,columns:2});
  assert(bot.submit(4,3,[
    {slide:page,shape:2002,field:"chart",value:edited},
    {slide:page,shape:2003,field:"table",value:cells.table},
  ]).applied);
  assert.match(first.shapes[1].chartText,/151/);
  assert.equal(first.shapes[2].table.boxes.length,3);
  assert(bot.undo(5).applied);
  assert.equal(first.shapes[2].table.boxes.length,4);
  assert.doesNotMatch(first.shapes[1].chartText,/151/);
  session.close();
});

test("Nested objects and templates validate identifiers, resources and layout references atomically", () => {
  const {model,session,first,bot} = example();
  const sheet = planSlides(model,0,"templates",{mode:"master",value:"主母版"});
  const master = sheet.templates.find(t=>t.kind==="master");
  const layout = sheet.templates.find(t=>t.parent===master.uid);
  const template = value => ({field:"templates",value});
  assert(bot.submit(1,0,[template(sheet.templates),{slide:first.uid,field:"layoutId",value:layout.uid}]).applied);
  assert.equal(first.layoutName,layout.name);
  assert(!bot.submit(2,1,[template([master])]).applied);
  assert.equal(model.templates.length,sheet.templates.length);
  const box = {uid:900,kind:"text",text:"new",x:2,y:4,width:60,height:20};
  const insert = children=>bot.submit(2,1,[{slide:first.uid,shape:899,field:"shape",value:{
    uid:899,kind:"group",text:"",x:0,y:0,width:100,height:80,children,viewport:{x:0,y:0,width:100,height:80}
  }}]);
  assert(!insert([{...box,insertedImage:"data:image/png;base64,AA=="}]).applied);
  assert(!insert([box,box]).applied);
  assert(!insert([{...box,uid:first.shapes[0].uid}]).applied);
  assert(insert([box]).applied);
  assert.equal(first.shapes.at(-1).children[0].text,"new");
  assert(bot.undo(3).applied);
  assert.equal(first.shapes.length,1);
  session.close();
});
