import assert from "node:assert/strict";

// Use the same history worker messages as the editors. The mock provider has
// no way to replace the worker's document, cursor, turn or commit identity.
export async function checkPartnerHistory(run, base) {
  const { sheetExample } = await import(new URL("sheet.mjs", base));
  const { slideExample } = await import(new URL("slides.mjs", base));
  for (const sheet of [true, false]) {
    const format = sheet ? "sheetlite" : "slidelite";
    const repo = sheet ? "finances" : "briefing";
    const model = sheet ? sheetExample() : slideExample(true);
    const selection = sheet ? { range: "C3:D9" } : { shapeIds: [4, 7] };
    let position = { page: 0, row: 0, column: 0 };
    const history = (action, data = {}) => JSON.parse(run("panelHistory", action, [],
      JSON.stringify({ format, position, selection, ...data })).source);
    history("init", { repo, model });
    const { turn, tools } = history("writer_start", { input: "核对并更新内容" });
    assert.deepEqual(tools.map(t => t.name).sort(), ["doc_activity", "doc_edit", "doc_history", "doc_read"]);
    const schema = tools.find(t => t.name === "doc_edit").parameters.properties;
    assert.equal(schema.operations.items.properties.ref.type, "string");
    assert.equal(schema.inspect.additionalProperties, false);
    let serial = 0;
    const call = (name, args = {}, id = String(++serial)) => history("writer_call", { turn, name, args, id });
    const fail = result => {
      assert.equal(result.ok, false, JSON.stringify(result).slice(0, 500));
      assert(!result.model);
    };
    const read = sheet ? { sheet: 1, range: "X12:Y12" } : { slide: 1, view: "notes" };
    const original = call("doc_read", read);
    assert.equal(original.ok, true, original.message);
    if (sheet) assert.equal(original.activity.range,selection.range);
    else assert.deepEqual(original.activity.shapeIds,selection.shapeIds);
    fail(call("doc_activity", { selection: { range: "B2" } }));
    const operations = sheet ? [
      { op: "number", cell: "X12", value: "21" },
      { op: "formula", cell: "Y12", value: "=X12*2" },
      { op: "format", range: "X12:Y12", bold: true },
    ] : [
      { op: "add_slide", slide: 2, layout: "twoObj" },
      { op: "notes", slide: 2, text: "先比较两组结果。" },
    ];
    const inspect = sheet ? read : { slide: 2, view: "notes" };
    const edit = { version: original.version, summary: "补充比较", operations, inspect };
    if (sheet) position = { ...position, page: 1 }; // Switching tabs is not an edit.
    const preview = call("doc_edit", { ...edit, preview: true });
    assert.equal(preview.ok, true, preview.message);
    assert(!preview.applied && !preview.model);
    assert(preview.details);
    if (sheet) assert.equal(preview.inspect.cells.find(c => c.cell === "Y12").value, "42");
    else assert.equal(preview.inspect.notes, "先比较两组结果。");
    fail(call("doc_edit", { ...edit, inspect: { ref: "C0" } }));
    fail(call("doc_edit", { ...edit, preview: "false" }));
    fail(call("doc_edit", { ...edit, operations: [...operations, { op: "save", path: "other" }] }));
    fail(call("doc_read", { ref: "commit://other/C0" }));
    fail(call("doc_read", { document: "other" }));
    fail(call("doc_edit", { ...edit, document: "other" }));
    fail(call("doc_history", { ref: "C999" }));
    fail(call("doc_open", { path: "other" }));
    assert.equal(history("state").version, original.version);

    const committed = call("doc_edit", edit, "apply");
    assert.equal(committed.state?.committed, true, JSON.stringify(committed).slice(0, 500));
    assert.deepEqual(committed.state.inspect, preview.inspect);
    assert.deepEqual(call("doc_edit", edit, "apply"), committed.state);
    fail(call("doc_edit", edit));
    if (sheet) {
      assert.equal(committed.model.active, 1);
      assert.equal(committed.model.savedPosition.page, 1);
      assert(!committed.model.sheets[1].cells.some(c => c.row === 11 && c.col === 23));
    } else {
      assert.equal(committed.model.slides.length, 2);
      assert.equal(committed.model.slides[1].shapes.length, 3);
    }
    const versions = call("doc_history", { count: 1 });
    assert.equal(versions.commits[0].name, "AI 助手");
    assert.equal(call("doc_history", { from: versions.next }).commits[0].id, "C0");
    const key = sheet ? "workbook" : "presentation";
    assert.deepEqual(call("doc_read", { ...inspect, ref: "C1" })[key], committed.state.inspect);
    const old = call("doc_history", { ...read, ref: "commit://" + repo + "/C0" });
    assert.deepEqual(old[key], original[key]);
    const restore = ref => call("doc_edit", { version: versions.version, summary: "恢复初稿",
      operations: [{ op: "restore", ref }] });
    fail(restore("commit://other/C0"));
    const restored = restore("C0");
    assert.equal(restored.state?.head, "C2");
    assert.equal(history("state").commits[0].cues[0].ref, old.ref);
    position = restored.model.savedPosition;
    assert.deepEqual(call("doc_read", read)[key], original[key]);
    history("writer_stop", { turn });
    fail(call("doc_read"));
  }
  console.log("Verified workspace AI target binding, projection, replay, same-document history and restore");
}
