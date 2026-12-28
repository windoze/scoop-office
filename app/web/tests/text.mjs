import assert from "node:assert/strict";

function checkWordDrop(run) {
  run("new");
  const file = () => JSON.parse(run("save").source);
  const { generation } = run("type", "甲乙丙丁");
  run("paginate", "", [0, generation]);
  const { caret } = run("geometry", "", [0, generation]);
  const png = run("render", "", [0, generation]).bytes;
  const original = run("place", "", [6, 0, 3, 0]);
  const hit = version => run("hit", "drop", [0, caret.x + 1, caret.y + caret.h / 2, version]);
  assert.equal(hit(generation - 1).source, undefined);
  const end = hit(generation);
  assert.equal(end.source, "12");
  assert(end.caret);
  assert.deepEqual(run("state").position, original.position);
  assert.throws(() => run("drop", "move", [12, generation, 3, 6]));
  assert.equal(run("drop", "move", [3, generation, 6, 3]).historyId, original.historyId);
  const moved = run("drop", "move", [12, generation, 6, 3]);
  assert.equal(moved.selected, "乙");
  assert.deepEqual(moved.position, [9, 0, 12, 0]);
  assert.equal(file().text, "甲丙丁乙");
  assert.throws(() => run("drop", "text", [3, generation], "过期"));
  assert.deepEqual(run("command", "撤销").position, original.position);
  assert.equal(file().text, "甲乙丙丁");
  const redo = run("command", "重做");
  const copy = run("drop", "copy", [0, redo.generation, 9, 12]);
  assert.equal(file().text, "乙甲丙丁乙");
  const inserted = run("drop", "text", [3, copy.generation], "🙂");
  assert.equal(file().text, "乙🙂甲丙丁乙");
  run("drop", "image", [7, inserted.generation], png);
  assert.equal(file().floats[0][6], 7);
  run("command", "撤销");
  assert.deepEqual(file().floats, []);
  assert.deepEqual(run("command", "撤销").position, copy.position);
}

// Exercise the published JS port against the linked editor. In particular,
// the revision checked by the UI is not a lock on the next worker command.
export async function checkText(run, base) {
  checkWordDrop(run);
  const { textConnections } = await import(new URL("text-sources.mjs", base));
  const ports = textConnections({
    call: (kind, text, args, data) => run(kind, text, args, data),
    blocked: () => false,
    apply: () => ports.committed(),
  });
  const start = text => {
    ports.revoke(true);
    run("new");
    if (text) run("type", text);
  };
  const connect = access => ports.connect({ actor: "review-task" }, access);
  const place = i => run("place", "", [i, 0, i, 0]);

  start("");
  const live = await connect({ document: true });
  run("type", "ABC");
  assert.equal((await live.read()).text, "ABC");
  const fixed = await connect({ from: 0, to: 3 });
  const first = await fixed.snapshot();
  assert.equal((await fixed.acceptChecked(1, first.revision)).code, "NoPermission");
  assert.equal(fixed.select, undefined);
  run("type", "D");
  assert.equal((await fixed.read()).text, "ABC");
  assert.equal((await live.read()).text, "ABCD");
  assert.equal((await fixed.since(first.revision)).state, "boundary");
  assert.equal((await fixed.locate(first.basis)).code, "Overlap");

  // Granting a suggestion capability never grants write or review access.
  const author = await connect({ from: 0, to: 3, suggest: true });
  const source = await author.snapshot();
  const change = [{ ref: await author.find("B"), text: "!" }];
  assert.equal((await author.suggest(1, change)).code, "PendingReview");
  assert.equal((await author.accept(1)).code, "NoPermission");
  assert.equal((await author.acceptChecked(1, source.revision)).code, "NoPermission");
  assert.equal((await author.reject(1)).code, "NoPermission");
  assert.equal((await author.submit(2, change)).code, "NoPermission");
  assert.equal((await author.status(1)).code, "PendingReview");
  assert.deepEqual((await author.syncReviews(0)).events, []);
  assert.equal((await live.read()).text, "ABCD");

  // Markers can neither request a layout nor displace the current selection.
  const { generation, position } = run("state");
  const boxes = (g, r) => run("geometry", "range", [0, g, 1, 2, r]).boxes;
  assert.deepEqual(boxes(generation, source.revision), []);
  run("paginate", "", [0, generation]);
  assert(boxes(generation, source.revision).length);
  assert.deepEqual(boxes(generation - 1, source.revision), []);
  assert.deepEqual(boxes(generation, source.revision - 1), []);
  assert.deepEqual(run("state").position, position);

  start("A1 B2 C3!");
  const all = await connect({ document: true });
  const middle = await connect({ from: 3, to: 5 });
  const last = await connect({ from: 6, to: 8 });
  const proposal = await connect({ from: 0, to: 8, suggest: true, review: true });
  const scope = await proposal.snapshot();
  const writes = [
    { ref: await proposal.find("1"), text: "54" },
    { ref: await proposal.find("3"), text: "67" },
  ];
  const reads = [scope.basis];
  const preview = await proposal.preview(writes, reads);
  assert.equal((await proposal.suggest(1, writes, reads)).code, "PendingReview");
  run("type", "?");
  assert.equal((await proposal.since(scope.revision)).state, "outside");
  assert.equal((await proposal.acceptChecked(1, preview.revision)).code, "Recheck");
  assert.equal((await proposal.status(1)).code, "PendingReview");
  assert.equal((await all.read()).text, "A1 B2 C3!?");
  const current = await proposal.preview(writes, reads);
  assert.equal((await proposal.acceptChecked(1, current.revision)).code, "Accepted");
  assert.equal((await proposal.acceptChecked(1, current.revision)).code, "Accepted");
  assert.equal(proposal.reviews().events.length, 1);
  assert.equal((await all.read()).text, "A54 B2 C67!?");
  assert.equal((await all.events(current.revision)).events[0].ranges.length, 2);
  assert.deepEqual((await last.events(current.revision)).events[0].ranges, [[8, 10]]);
  assert.equal((await last.read()).text, "C67");
  assert.deepEqual((await proposal.events(current.revision)).events, []);
  run("command", "撤销");
  assert.equal((await middle.read()).text, "B2");
  assert.equal((await all.read()).text, "A1 B2 C3!?");

  start("预算10万元\n摘要待补");
  const summary = await connect({ document: true, suggest: true, review: true });
  const paragraph = await summary.paragraph(await summary.find("预算"));
  const update = [{ ref: await summary.find("摘要待补"), text: "预算为10万元" }];
  assert.equal((await summary.suggest(1, update, [paragraph])).code, "PendingReview");
  place(Buffer.byteLength("预算10万元"));
  run("type", "，改为12万元");
  assert.equal((await summary.accept(1)).code, "Refresh");
  assert.equal((await summary.read()).text, "预算10万元，改为12万元\n摘要待补");

  start("A!");
  const seen = Promise.withResolvers();
  const expiring = await connect({ from: 0, to: 1, suggest: true, review: true, onReview: seen.resolve });
  const initial = await expiring.read();
  assert.equal((await expiring.suggest(1, [{ ref: await expiring.find("A"), text: "B" }])).code, "PendingReview");
  for (let i = 0; i < 256; ++i) run("type", "x");
  assert.equal((await expiring.status(1)).code, "PendingReview");
  run("type", "y");
  ports.committed();
  const timeout = setTimeout(() => seen.reject(new Error("Missing expiry notice")), 2500);
  try {
    const event = await seen.promise;
    assert.equal(event.code, "Refresh");
    assert.equal(event.reason, "HistoryExpired");
  } finally { clearTimeout(timeout); }
  assert.equal((await expiring.events(initial.revision)).code, "HistoryExpired");
  assert.equal((await expiring.syncReviews(0)).events.length, 1);
  assert.equal(expiring.reviews().events.length, 1);
  ports.revoke(true);
}
