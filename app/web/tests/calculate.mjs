import assert from "node:assert/strict";

export async function checkCalculate(base) {
  const { recalculate, workbookLocalMillis } = await import(new URL("calculate.mjs", base));
  const { panelEdit } = await import(new URL("panel-engine.mjs", base));
  const { workbookConnections } = await import(new URL("workbook-sources.mjs", base));
  const edit = data => panelEdit("sheet", data);
  const formula = (row, expr, value = "") => ({ row, col: 0, kind: "number", formula: expr, value });
  const cells = [
    formula(0, "A2+1"), formula(1, "SUM(B2:$B$1,2)"),
    formula(2, "AVERAGE(B1:B3)"), formula(3, "MIN(B1:B3) + MAX(B1:B3)"),
    formula(4, "COUNT(B1:B4)"), formula(5, "'分 表'!A1 + (B1 * -B2 / 2)"),
    formula(6, "A8"), formula(7, "SUM(A7:A8)"),
    formula(8, "1 / 0"), formula(9, "UNKNOWN(2)", "117"),
    formula(10, "SUM('分 表'!A1:XFD1048576)"), formula(11, "10-5-2 + 50%"),
    formula(12, "A9 + 1"), formula(13, "B1+2*3^2"), formula(14, "B2 > 0", "1"),
    { row: 0, col: 1, kind: "number", value: "2" },
    { row: 1, col: 1, kind: "number", value: "4" },
    { row: 2, col: 1, kind: "text", value: "9" },
  ];
  const book = { sheets: [
    { name: "主表", cells },
    { name: "分 表", cells: [
      { row: 0, col: 0, kind: "number", value: "6" },
      { row: 1048575, col: 16383, kind: "number", value: "3" },
    ] },
  ] };
  recalculate(book);
  assert.deepEqual(cells.slice(0, 15).map(c => c.value),
    ["9", "8", "3", "6", "2", "2", "#CIRC!", "#CIRC!", "#DIV/0!", "117", "9", "3.5", "#DIV/0!", "20", "1"]);
  assert.equal(cells[6].kind, "error");
  cells[15].value = "6";
  cells[7].formula = "B2";
  recalculate(book);
  assert.equal(cells[0].value, "13");
  assert.equal(cells[6].value, "4");
  assert.equal(cells[6].kind, "number");
  // The same before/after-midnight vectors run in the native port tests.
  const clock = (getTime, offset) => ({ getTime: () => getTime, getTimezoneOffset: () => offset });
  const instant = -8 * 3600000;
  const dates = { sheets: [{ name: "F", cells: [formula(0, "TODAY()"), formula(1, "NOW()")] }] };
  recalculate(dates, workbookLocalMillis(clock(instant - 1, -480)));
  assert.equal(dates.sheets[0].cells[0].value, "25568");
  recalculate(dates, workbookLocalMillis(clock(instant, -480)));
  assert.deepEqual(dates.sheets[0].cells.map(c => c.value), ["25569", "25569"]);
  recalculate({ ...dates, date1904: true }, 0);
  assert.equal(dates.sheets[0].cells[0].value, "24107");

  const blank = { name: "Sheet1", uid: 9, cells: [] };
  const data = { sheets: [blank], styles: [{}] };
  const types = edit({ ...data, action: "input", items:
    ["001", "TRUE", "'=A1", "1900-02-29", "2024-02-29", "2023-02-29", "25%", "25.50%"]
      .map((value, col) => [0, col, value]) });
  assert.deepEqual(types.cells.map(c => c.value),
    ["001", "1", "=A1", "60", "45351", "2023-02-29", "0.25", "0.255"]);
  assert.deepEqual(types.styles.map(s => s.format), ["General", "yyyy-mm-dd", "0%", "0.00%"]);
  assert.deepEqual(edit({action:"stackedText", items:["中é👩‍💻"]}), ["中\né\n👩‍💻"]);
  assert.deepEqual(edit({action:"cellExtents", items:[[90,80,20,35]]}), [[-90,20,80,80]]);
  const savedRows = [[0,36,false],[1,21,true,true],[2,48,false,false,false,true]];
  assert.deepEqual(edit({action:"autoHeight",rows:savedRows,first:0,last:1}),
    [[1,0,true,true],savedRows[2]]);
  const measured = edit({action:"measureRows",rows:savedRows,heights:[[0,60],[1,60],[2,60]]});
  assert.deepEqual(measured, [savedRows[0],savedRows[1],[2,60,false,false,false,true]]);
  const validations = edit({ ...data,action:"validation",range:[1,0,2,0],
    rule:{kind:"whole", formula1:"1", formula2:"10", showError:true,
      promptTitle:"数量", errorTitle:"超出限额", error:"最多十个"} });
  assert.match(validations[0].hint,/提示标题「数量」.*错误标题「超出限额」.*最多十个/);
  const constrained = { ...data, sheets:[{ ...blank,validations,cells:[
    {row:0,col:0,kind:"number",value:"12"}, {row:1,col:0,kind:"number",value:"3"} ]}]};
  assert.throws(() => edit({ ...constrained, action:"input", items:[[1,0,"5"],[2,0,"12"]] }), /最多十个/);
  assert.throws(() => edit({ ...constrained, action:"input", items:[[1,0,"=A1+1"]] }), /超出限额/);
  assert.throws(() => edit({ ...constrained, action:"fill", range:[0,0,2,0],down:true }), /A2/);
  assert.equal(edit({ ...constrained, action:"input", items:[[1,0,"6"]] }).cells[0].value,"6");
  const column = [{ row: 0, col: 1, formula: "A1+$A$1", value: "2", kind: "number" }];
  const fill = edit({ ...data, action: "fill", down: true, range: [0, 1, 2, 1],
    sheets: [{ ...blank, cells: column }] });
  assert.equal(fill.cells[1].formula, "A3+$A$1");
  const sort = edit({ ...data, action: "sort", descending: true, range: [0, 0, 3, 1],
    sheets: [{ ...blank, cells: [...column, ...fill.cells,
      { row: 3, col: 1, formula: "A4+$A$1", value: "9", kind: "number" },
      ...[0, 2, 3].map(row => ({ row, col: 0, value: row === 3 ? "9" : "2", kind: "number" }))] }] });
  assert.equal(sort.cells.length, 6);
  assert.equal(sort.cells[0].value, "9");
  assert.equal(sort.cells[3].formula, "A2+$A$1");
  assert.equal(sort.cells[4].remove, true);

  const doc = { model: data, revision: 0, structure: 0 };
  let published = 0;
  const hub = workbookConnections(doc, null, () => false, change => {
    change.apply();
    doc.revision++;
    published++;
  });
  const range = { sheet: 9, range: [0, 0, 1, 1] };
  const port = hub.connect({ actor: "agent" }, { scope: [range], write: true, review: true, suggest: true });
  const writes = [{ sheet: 9, row: 0, column: 0, kind: "number", value: "7" }];
  assert.equal(port.read(range).revision, 0);
  assert.equal((await port.preview(0, Array(1))).code, "InvalidRange");
  for (const field of ["value", "kind", "style"])
    assert.equal((await port.submit(1, 0, [{ ...writes[0], [field]: null }])).code, "InvalidRange");
  assert.equal((await port.suggest(1, 0, [{ ...writes[0], kind: "formula", value: "Z1" }])).code, "Forbidden");
  assert.equal((await port.suggest(1, 0, writes)).code, "PendingReview");
  assert.equal((await port.suggest(2, 0, writes)).code, "PendingReview");
  assert.equal((await port.suggest(3, 0, writes)).code, "PendingReview");
  for (doc.revision = 1; doc.revision <= 8; doc.revision++) port.read(range);
  assert.equal((await port.preview(0, writes)).code, "HistoryExpired");
  doc.revision = 256;
  assert.equal(port.status(1).code, "PendingReview");
  assert.equal((await port.accept(1)).code, "Accepted");
  assert.equal((await port.accept(1)).code, "Accepted");
  assert.equal((await port.suggest(1, 0, [{ value: "7", kind: "number", column: 0, row: 0, sheet: 9 }])).replayed, true);
  assert.equal(published, 1);
  assert.equal(port.status(2).reason, "HistoryExpired");
  assert.equal((await port.accept(3)).code, "Refresh");
  assert.equal(port.read(range).cells[0].value, "7");
  const next = [{ ...writes[0], value: "10" }];
  assert.equal((await port.suggest(4, 257, next)).code, "PendingReview");
  doc.structure++;
  assert.equal(port.status(4).reason, "HistoryExpired");
  hub.close();
  assert.equal(port.status(1).code, "Disconnected");

  // A synchronous read may arrive before the renderer has retrieved the
  // latest formula results. Use the revision's own clock at that boundary.
  const today = formula(0, "TODAY()", "0");
  const current = {
    model: { sheets: [{ ...blank, cells: [today] }], styles: [{}] },
    revision: 0, localMillis: 0,
  };
  const fresh = workbookConnections(current, null, () => false, () => assert.fail("Unexpected publication"));
  const reader = fresh.connect({ actor: "observer" }, { document: true, suggest: true, review: true });
  assert.equal(reader.read(range).cells[0].value, "25569");
  const dependent = [{ ...writes[0], row: 1, kind: "formula", value: "A1+1" }];
  assert.equal((await reader.suggest(1, 0, dependent)).code, "PendingReview");
  current.revision++;
  current.localMillis = 86400000;
  assert.equal(reader.read(range).cells[0].value, "25570");
  assert.equal((await reader.accept(1)).code, "Refresh");
  assert.equal(reader.status(1).reason, "PreconditionFailed");
  fresh.close();
  console.log("Verified Wasm sheet entry, fill, sort, civil dates, formulas, replay and approval expiry");
}
