import assert from "node:assert/strict";

export async function checkFormats(run, base) {
  const { sheetExample } = await import(new URL("sheet.mjs", base));
  const { slideExample } = await import(new URL("slides.mjs", base));
  const { recalculate, shiftFormula } = await import(new URL("calculate.mjs", base));
  const save = (model, ext) => {
    const { bytes } = run("panelSave", ext, [], JSON.stringify(model));
    const signature = ["xlsx", "pptx", "ods", "odp"].includes(ext) ? [80, 75] : [208, 207];
    assert.deepEqual([...bytes.slice(0, 2)], signature, ext);
    return bytes;
  };
  const open = (data, ext) => JSON.parse(run("panelOpen", ext, [], data).source);

  assert.throws(() => run("inspect", "docx", [], new Uint8Array([80, 75, 3, 4])));
  for (const ext of ["docx", "odt", "doc", "wps"]) {
    run("new");
    run("type", "文字与表格 2026");
    const data = run("export", ext).bytes;
    assert.equal(run("inspect", "xlsx", [], data).source, ext);
    assert.equal(run("inspect", "", [], data).source, ext);
    run("new");
    const state = run("open", ext, [], data);
    const pages = run("paginate", "", [0, state.generation]);
    assert(pages.complete && pages.count > 0);
    assert(run("command", "全选").selected.includes("文字与表格 2026"), ext);
    if (ext === "wps") {
      run("new");
      run("open", "wpt", [], data);
      assert(run("command", "全选").selected.includes("文字与表格 2026"));
    }
  }
  run("new");
  run("type", "Scoop Office, Aa 2026");
  run("command", "全选");
  const face = "DejaVu Serif";
  const before = run("state").family;
  assert.equal(run("family", face).family, face);
  assert.equal(run("command", "撤销").family, before);
  assert.equal(run("command", "重做").family, face);
  const buffer = run("export", "docx").bytes;
  run("new");
  run("open", "docx", [], buffer);
  assert.equal(run("command", "全选").family, face);
  const version = run("state").generation;
  for (const ext of ["xlsx", "xls", "ods", "et"]) {
    const model = open(save(sheetExample(), ext), ext);
    assert.equal(model.sheets.length, 2, ext);
    if (ext === "et") assert.equal(open(save(model, ext), "ett").sheets.length, 2);
    const match = (m, row, col) => m.sheets[0].cells.find((c) => c.row === row && c.col === col);
    const quantity = match(model, 2, 2);
    assert.equal(Number(quantity.value), 12, ext);
    quantity.value = "20";
    if (ext === "xlsx") {
      const original = model.styles[quantity.style ?? 0];
      quantity.style =
        model.styles.push({ ...original, font: face, size: 23, underline: true, strike: true }) - 1;
    }
    recalculate(model);
    assert.equal(Number(match(model, 2, 4).value), 33600, ext);
    const back = open(save(model, ext), ext);
    assert.equal(Number(match(back, 2, 2).value), 20, ext);
    if (ext === "xlsx") {
      const saved = back.styles[match(back, 2, 2).style ?? 0];
      assert.deepEqual([saved.font, saved.size, saved.underline, saved.strike], [face, 23, true, true]);
    }
    assert.equal(Number(match(back, 2, 4).value), 33600, ext);
    assert(back.sheets[0].merges.length, ext);
  }
  const calcCases = [
    ['IF(B2>=5,"高","低")', "高"],
    ["IF(TRUE,B2,D2)", "5"],
    ['IFERROR(1/0,"-")', "-"],
    ['SUMIF(A2:A4,"甲",B2:B4)', "13"],
    ['COUNTIF(B2:B4,">=5")', "2"],
    ['AVERAGEIF(A2:A4,"甲",B2:B4)', "6.5"],
    ['SUMIFS(B2:B4,A2:A4,"甲",B2:B4,"<7")', "5"],
    ['COUNTIFS(A2:A4,"甲",B2:B4,">3")', "2"],
    ["COUNTBLANK(A1:A5)", "2"],
    ["COUNTA(A1:A5)", "3"],
    ['VLOOKUP("乙",A2:B4,2,FALSE)', "2"],
    ['MATCH("乙",A2:A4,0)', "2"],
    ["INDEX(B2:B4,3)", "8"],
    ["XLOOKUP(8,B2:B4,A2:A4)", "甲"],
    ["ROUND(-2.675,2)", "-2.68"],
    ["MOD(-3,2)", "1"],
    ["AND(B2=5,NOT(FALSE))", "1"],
    ['"季度"&MID("一二三",2,2)', "季度二三"],
    ['TEXT(DATE(2024,2,29),"yyyy-mm-dd")', "2024-02-29"],
    ["MONTH(DATE(2024,13,2))", "1"],
    ["TIME(12,0,0)", "0.5"],
    ["PRODUCT(B2:B4)", "80"],
    ["IFERROR(D23,1)", "#CIRC!"],
    ["UNKNOWN(A1)", "117"],
    ["2^3^2", "64"],
    ["-2^2", "4"],
    ['AVERAGEIFS(B2:B4,A2:A4,"甲")', "6.5"],
    ['IFNA(MATCH(3,B2:B4,0),"无")', "无"],
    ["SUM(B:B)", "15"],
    ["SUM($B:$B)", "15"],
    ["SUM(101:102)", "0"],
    ['SUMIF(A:A,"甲",B:B)', "13"],
    ['COUNTIF(A:A,"")', "1048573"],
    ['COUNTIFS(A:A,"<>",B:B,">4")', "2"],
    ['AVERAGEIFS(B:B,A:A,"甲")', "6.5"],
    ["MEDIAN(B:B)", "5"],
    ["LARGE(B2:B4,2)", "5"],
    ["SMALL(B2:B4,1)", "2"],
    ["SUMPRODUCT(B2:B4,B2:B4)", "93"],
    ["AGGREGATE(9,1,B2:B4)", "13"],
    ["SUBTOTAL(109,B2:B4)", "13"],
    ["SUM(GROUPBY(A2:A4,B2:B4,SUM,0,0))", "15"],
    ["ROUND(CHISQ.INV(0.95,2),5)", "5.99146"],
    ['IMABS("3+4i")', "5"],
    ["ROUND(PRICE(DATE(2008,2,15),DATE(2017,11,15),0.0575,0.065,100,2,0),2)", "94.63"],
    ['SUM(FILTERXML("<a><v>2</v><v>3</v></a>","//v"))', "5"],
    ["SUM(FREQUENCY(B2:B4,{2;6}))", "3"],
    ["ROUND(SUM(TREND({3;5;7},{1;2;3},{4;5})),4)", "20"],
    ['XLOOKUP(3,{4,2,1},{40,20,10},0,1,-2)',"40"],
    ['XMATCH("a~*b",{"azb","a*b"},2)',"2"],
    ['REGEXTEST("AbC","abc",1)',"1"],
    ['REGEXEXTRACT("订单 AB-123","[A-Z]+-[0-9]+")',"AB-123"],
    ['REGEXREPLACE("x1y2","([0-9])","<$1>",-1)',"x1y<2>"],
    ['TEXT(-1234.5,"[Blue]#,##0.00;[Red](#,##0.00);-")',"(1,234.50)"],
  ];
  assert.equal(shiftFormula("SUM(A:$C,$1:4,A$5,\"A1\",'A1'!B2)", 2, 1), "SUM(B:$C,$1:6,B$5,\"A1\",'A1'!C4)");
  const calc = sheetExample(true);
  calc.sheets[0].rows = [[2, 21, true]];
  calc.sheets[0].cells = calcCases.map(([formula], row) => ({
    row,
    col: 3,
    kind: "number",
    formula,
    value: "117",
  }));
  ["甲", "乙", "甲"].forEach((value, i) => {
    calc.sheets[0].cells.push(
      { row: i + 1, col: 0, kind: "text", value },
      { row: i + 1, col: 1, kind: "number", value: ["5", "2", "8"][i] }
    );
  });
  const result = JSON.parse(run("sheetCalc", "", [], JSON.stringify(calc)).source)[0];
  for (const [i, [expression, expected]] of calcCases.entries())
    assert.equal(result.find(([r, c]) => r === i && c === 3)[3], expected, expression);
  const budget = {
    derived: true,
    styles: [{}],
    sheets: [
      {
        name: "source",
        rules: [{ range: [1, 1, 2, 1], kind: "dataBar", color: "85B4F5" }],
        cells: [
          { row: 0, col: 0, value: "项目" },
          { row: 0, col: 1, value: "值" },
          { row: 1, col: 0, value: "甲" },
          { row: 1, col: 1, value: "2", kind: "number" },
          { row: 2, col: 0, value: "甲" },
          { row: 2, col: 1, value: "5", kind: "number" },
          { row: 0, col: 3, formula: "SEQUENCE(3,2)", value: "", kind: "number" },
        ],
      },
    ],
  };
  const evaluate = (input) => JSON.parse(run("sheetCalc", "", [], JSON.stringify(input)).source);
  const derived = evaluate(budget)[0];
  assert.equal(derived.find(([r, c]) => r === 2 && c === 4)[6], "D1");
  assert.equal(derived.find(([r, c]) => r === 2 && c === 1)[9], "85B4F5");
  const report = evaluate({
    ...budget,
    pivot: {
      range: [0, 0, 2, 1],
      rowField: 0,
      valueField: 1,
      source: "source",
      operation: "sum",
      name: "PivotTable1",
    },
    title: "透视表",
  });
  delete report.id;
  assert.equal(report.cells.at(-1).value, "7");
  budget.sheets.push(report);
  const analysis = open(save(budget, "xlsx"), "xlsx");
  assert.equal(analysis.sheets[1].pivots[0].source, "source");
  assert.equal(analysis.sheets[0].rules[0].kind, "dataBar");
  const filtered = evaluate({ ...analysis, filter: { index: 0, range: [0, 0, 3, 1], value: "甲" } });
  const expected = [{ col: 0, values: ["甲"], blank: false }];
  assert.deepEqual(filtered.filters, expected);
  const filteredBook = structuredClone(analysis);
  const { autoFilter, filters, rows: filteredRows } = filtered;
  Object.assign(filteredBook.sheets[0], { autoFilter, filters, rows: filteredRows });
  const savedFilter = open(save(filteredBook, "xlsx"), "xlsx");
  assert.equal(savedFilter.sheets[0].autoFilter, "A1:B4");
  assert.deepEqual(savedFilter.sheets[0].filters, expected);
  assert.deepEqual(savedFilter.sheets[0].rows, filteredRows);
  const all = evaluate({ ...savedFilter, filter: { index: 0, clear: true } });
  assert.equal(all.autoFilter, "");
  assert.deepEqual(all.rows, analysis.sheets[0].rows);
  assert.equal(analysis.sheets[0].cells.find((c) => c.row === 2 && c.col === 4).spill, "D1");
  const combo = evaluate({ ...savedFilter, filter:{index:0, range:[0,0,3,1],col:1,kind:"compare",value:">2"} });
  assert.equal(combo.filters.length,2);
  assert.deepEqual(combo.rows.map(r => r[0]), [1,3]);
  const store = { ...budget,sheets:[{name:"data", cells:[
    ["地区","店铺","收入","数量"],["东","甲",10,2],["西","乙",20,3],["东","丙",40,8]
  ].flatMap((line,row) => line.map((v,col) => ({row,col,value:String(v),kind:typeof v === "number"?"number":"text"})))}]};
  const grouped = evaluate({...store,title:"Report",pivot:{name:"P1",source:"data",range:[0,0,3,3],
    rowFields:[0,1],values:[{field:2},{field:3,operation:"average"}],slicers:[{field:0,selected:["东"]}]}});
  delete grouped.id;
  store.sheets.push(grouped);
  const reopenedPivot = open(save(store,"xlsx"),"xlsx");
  const spec = reopenedPivot.sheets[1].pivots[0];
  assert.deepEqual(spec.rowFields,[0,1]);
  assert.equal(spec.values[1].operation,"average");
  assert.deepEqual(spec.slicers[0].selected,["东"]);
  assert.equal(reopenedPivot.sheets[1].cells.at(-1).value,"5");
  const full = evaluate({...reopenedPivot,pivot:{...spec,slicers:[]},refresh:1,title:"Report"});
  assert.equal(full.cells.find(c=>c.row===4 && c.col===2).value,"70");
  const formatBook = sheetExample();
  const page = formatBook.sheets[0];
  page.notes = [{ row: 1, col: 0, author: "审阅", text: "复核 <1> & 2" }];
  page.validations = [{
    ranges: [[2, 2, 7, 2]], kind: "whole", formula1: "1", formula2: "500", allowBlank: true,
    showInput: true, showError: true, prompt: "输入数量", errorTitle: "请核对数量",
  }];
  page.rules = [{ range: [2, 2, 7, 2], kind: "greaterThanOrEqual", value: "30",
    color: "FFC35A", bold: true, stopIfTrue: true }];
  page.rows = [[3, 35, false]];
  page.columns = [[0, 3, 18, false]];
  page.drawings = [
    {
      row: 0,
      col: 7,
      width: 320,
      height: 180,
      offsetX: 5,
      chart: {
        kind: "line",
        title: "工程预算",
        legend: true,
        series: [{ name: "金额", labelRef: "'建设预算'!$A$3:$A$8", valueRef: "'建设预算'!$E$3:$E$8" }],
      },
    },
  ];
  Object.assign(formatBook.styles[3], {
    format: "¥#,##0.00",
    wrap: true,
    vertical: "top",
    indent: 2,
    bottom: "medium",
    bottomColor: "146737",
  });
  page.cells.find((c) => c.row === 2 && c.col === 2).value = "30";
  const reopened = open(save(formatBook, "xlsx"), "xlsx");
  assert.deepEqual(reopened.sheets[0].notes, page.notes);
  const validation = reopened.sheets[0].validations[0];
  assert.equal(validation.hint, "验证条件 · 整数 1 至 500 · 允许空白 · 输入数量 · 错误标题「请核对数量」");
  for (const [field, value] of Object.entries(page.validations[0]))
    assert.deepEqual(validation[field], value, field);
  assert.equal(reopened.sheets[0].rules[0].stopIfTrue, true);
  const highlighted = evaluate({ ...reopened, derived: true })[0].find(([r, c]) => r === 2 && c === 2);
  assert.equal(highlighted[7], "FFC35A");
  assert.equal(highlighted[11], true);
  const drawing = reopened.sheets[0].drawings[0];
  assert.equal(drawing.chart.series[0].values[0], "50400");
  assert.equal(drawing.chart.series[0].labels[1], "信息标牌");
  assert.equal(drawing.offsetX, 5);
  assert.equal(reopened.sheets[0].rows[0][1], 35);
  assert.equal(reopened.sheets[0].columns[0][2], 18);
  const style = reopened.styles[reopened.sheets[0].cells.find((c) => c.row === 2 && c.col === 4).style];
  assert.deepEqual(
    [style.bottom, style.bottomColor, style.indent, style.vertical, style.wrap],
    ["medium", "146737", 2, "top", true]
  );
  assert.equal(
    JSON.parse(run("sheetCalc", "", [], JSON.stringify(reopened)).source)[0].find(
      ([r, c]) => r === 2 && c === 4
    )[4],
    "¥50,400.00"
  );
  // Opening or creating a workbook after another one must not leak its date system.
  const dateBook = { ...sheetExample(), date1904: true };
  assert.equal(open(save(dateBook, "xlsx"), "xlsx").date1904, true);
  assert.equal(open(save(sheetExample(true), "xlsx"), "xlsx").date1904, false);
  // Only the exact successful history record may supply derived results.
  // Revision and civil time can coincide across separate documents.
  const history = (action, data) =>
    JSON.parse(run("panelHistory", action, [], JSON.stringify({ format: "sheetlite", ...data })).source);
  const initial = sheetExample(true), position = { page: 0, row: 0, column: 0 };
  history("init", { repo: "bookA", model: initial, position });
  const recordSheet = (sheetSession, sheetRevision, value) => {
    const model = sheetExample(true);
    const stamp = { sheetSession, sheetRevision, localMillis: 0 };
    model.sheets[0].cells = [{ row: 0, col: 0, kind: "number", formula: "TODAY()+" + value, value: "" }];
    history("record", { actor: "planner", summary: "更新单元格", model: { ...model, ...stamp }, position });
    return { ...stamp, recordedSheet: true, derived: true };
  };
  const recorded = recordSheet("bookA", 1, 1);
  assert.equal(evaluate(recorded)[0][0][3], "25570");
  assert.equal(evaluate({ ...recorded, localMillis: 1 }), null);
  assert.equal(evaluate({ ...recorded, sheetSession: "other" }), null);
  const undone = recordSheet("bookA", 2, 0);
  assert.equal(evaluate(recorded), null);
  assert.equal(evaluate(undone)[0][0][3], "25569");
  const state = history("state", {});
  history("restore", { value: "C0", expected: state.version });
  assert.equal(evaluate(undone), null);
  history("init", { repo: "bookB", model: initial, position });
  const other = recordSheet("bookB", 1, 3);
  assert.equal(evaluate(recorded), null);
  assert.equal(evaluate(other)[0][0][3], "25572");
  open(save(initial, "xlsx"), "xlsx");
  assert.equal(evaluate(other), null);
  for (const ext of ["pptx", "ppt", "odp", "dps"]) {
    const deck = open(save(slideExample(), ext), ext);
    assert.equal(deck.slides.length, 3, ext);
    const title = deck.slides[0].shapes.find((s) => s.text.includes("沿河而行"));
    assert(title, ext);
    title.text = "沿河而行 · 复核";
    if (ext === "pptx") Object.assign(title, { font: face, underline: true, formatted: true });
    const again = open(save(deck, ext), ext);
    if (ext === "pptx") {
      const saved = again.slides[0].shapes.find((s) => s.text.includes("复核"));
      assert.deepEqual([saved.font, saved.underline], [face, true]);
    }
    assert(
      again.slides[0].shapes.some((s) => s.text.includes("复核")),
      ext
    );
  }
  // The empty title frames survive a file round trip, but their editing
  // prompts must never become slide content.
  const cover = slideExample(true);
  for (const deck of [cover,open(save(cover,"pptx"),"pptx")]) {
    assert.equal(deck.slides.length,1);
    assert.equal(deck.slides[0].layout,"title");
    assert.deepEqual(deck.slides[0].shapes.map(s=>[s.placeholder,s.text]),[["ctrTitle",""],["subTitle",""]]);
  }
  // Separate from the legacy payload above, exercise the full authored deck.
  const { prepareDeck, styles } = await import(new URL("presentation.mjs", base));
  const { slideLineStyle, slideArc } = await import(new URL("slides.mjs",base));
  const arc = {kind:"arc",stroke:"127063",x:12,y:15,width:320,height:170};
  arc.lineStyle = slideLineStyle(arc, {
    width:4,join:"miter",miter:8,compound:"tri",cap:"rnd",opacity:.45,
    pattern:[1,3,5,7],dash:"custom",
    start:{kind:"stealth",w:"lg",len:"med"},end:{kind:"oval",w:"sm",len:"lg"}
  });
  const lineDeck = {width:960,height:540,slides:[{shapes:[arc]}]};
  const savedArc = prepareDeck(open(save(lineDeck,"pptx"),"pptx")).slides[0].shapes[0];
  assert.equal(savedArc.pen.width,4);
  assert.equal(savedArc.pen.opacity,.45);
  assert.deepEqual(savedArc.pen.pattern,[1,3,5,7]);
  assert.equal(savedArc.pen.start.width,20);
  assert.equal(savedArc.pen.end.length,20);
  assert.equal(savedArc.pen.compound,"tri");
  assert.match(slideArc(320,170,270,0),/ A160,85 0 0 1 /);
  // Rendered SmartArt primitives stay separate from the editable outline.
  const diagram = {
    kind: "smartArt", diagramLayout: "hierarchy", text: "总办\n\t人事\n\t研发",
    x: 20, y: 30, width: 480, height: 270
  };
  const chartDeck = {width: 960, height: 540, slides: [{shapes: [diagram]}]};
  const importedDiagram = prepareDeck(open(save(chartDeck, "pptx"), "pptx"));
  const org = importedDiagram.slides[0].shapes[0];
  assert.equal(org.kind, "smartArt");
  assert.equal(org.diagramLayout, "hierarchy");
  assert.equal(org.text, diagram.text);
  assert.ok(org.visuals.some(shape => shape.text === "研发"));
  org.text += "\n\t\t工程组";
  const changed = open(save(importedDiagram, "pptx"), "pptx").slides[0].shapes;
  assert.equal(changed.length, 1);
  assert.equal(changed[0].text, org.text);
  assert.ok(changed[0].visuals.some(shape => shape.text === "工程组"));
  // Hanging indents, a leading tab and the actual spaces survive save/reopen.
  const layout = {left:24,right:1,indent:-22,firstTab:12,hangingPunct:true,line:{value:1.45,relative:true},before:{value:14.35}};
  const label = {kind:"text",text:"\t甲  乙",width:200,height:60,x:10,y:10,
    paragraphs:[{layout,runs:[{text:"\t甲  乙",style:{font:"微软雅黑",size:14,spacing:0.9}}]}]};
  const spaced = {width:960,height:540,slides:[{shapes:[label]}]};
  const [projected] = prepareDeck(open(save(spaced,"pptx"),"pptx")).slides[0].shapes;
  assert.deepEqual(projected.paragraphs[0].layout,layout);
  assert.equal(projected.paragraphs[0].runs[0].style.spacing,0.9);
  assert.equal(projected.text,label.text);
  const authored = prepareDeck(slideExample());
  authored.theme = styles[1];
  for (const [i, p] of authored.slides.entries()) {
    p.section = i < 2 ? "{A2859711-4071-4B30-984C-E69284C9037F}" : "{D93F0DC2-13F2-4097-AE57-51108D44D4A1}";
    p.sectionName = i < 2 ? "起始" : "汇总";
    p.layout = "titleOnly";
    p.layoutName = "标题";
    p.transition = {
      effect: ["fade", "push", "wipe"][i],
      duration: 650,
      advance: 4000,
      click: true,
      direction: "l",
    };
    p.animations = ["fade", "wipe", "fly", "zoom", "appear"].map((effect, j) => ({
      target: p.shapes[j].uid,
      trigger: ["click", "with", "after", "click", "click"][j],
      duration: 600,
      delay: 50,
      exit: j === 4,
      effect,
    }));
  }
  const restored = open(save(authored, "pptx"), "pptx");
  assert.deepEqual(restored.theme, authored.theme);
  for (const [i, s] of restored.slides.entries()) {
    const original = authored.slides[i];
    for (const key of ["uid", "section", "sectionName", "layout", "layoutName", "transition", "animations"])
      assert.deepEqual(s[key], original[key], key);
    assert.deepEqual(
      s.shapes.map((r) => r.uid),
      original.shapes.map((r) => r.uid)
    );
  }
  // Media must survive an edit and a save without riding in the JSON snapshot.
  const picture =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const sample = {width:960,height:540,slides:[{shapes:[]}]};
  sample.slides[0].shapes.push({
    kind: "picture",
    x: 10,
    y: 10,
    width: 40,
    height: 40,
    insertedImage: "data:image/png;base64," + picture,
  });
  let content = save(sample, "dps");
  for (const ext of ["dpt", "dps"]) {
    const result = run("panelOpen", ext, [], content);
    assert(!result.source.includes("base64,"));
    const deck = JSON.parse(result.source);
    const shape = deck.slides[0].shapes[0];
    assert.equal(shape.media, 0);
    assert.equal(result.media.length, 1);
    const blob = result.media[shape.media];
    assert.equal(blob.type, "image/png");
    assert.equal(Buffer.from(await blob.arrayBuffer()).toString("base64"), picture);
    shape.x += 10;
    content = save(deck, "dps");
  }
  const imported = structuredClone(sample);
  imported.slides[0].shapes[0].name = "码头地图";
  imported.slides.push({ shapes: [{ kind: "text", text: "另一个对象" }] });
  const moved = prepareDeck(open(save(imported, "pptx"), "pptx"));
  const from = moved.slides.shift().shapes[0];
  assert.equal(from.name, "码头地图");
  moved.slides[0].shapes.push({ ...from, uid: 77, x: 50 });
  const movedFile = run("panelOpen", "pptx", [], save(moved, "pptx"));
  const pasted = JSON.parse(movedFile.source).slides[0].shapes[1];
  assert.equal(pasted.kind, "picture");
  assert.equal(pasted.name, "码头地图");
  assert.equal(pasted.x, 50);
  assert.equal(Buffer.from(await movedFile.media[pasted.media].arrayBuffer()).toString("base64"), picture);
  assert.equal(run("state").generation, version, "sheets or slides replaced the text session");
  assert.throws(() => open(new Uint8Array([1, 2]), "pptx"));
  console.log(
    "Verified 12 Office formats, 3 template inputs, slide media, text, formula updates, slide edits and workspace isolation"
  );
}
