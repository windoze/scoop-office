import assert from "node:assert/strict";

export async function sheetAnalysis(page, url) {
  await page.goto(url);
  await page.click('[data-new="sheet"]');
  const cell = (ref) => page.locator('[data-cell="' + ref + '"]');
  const go = async (address) => {
    await page.fill("#address", address);
    await page.press("#address", "Enter");
    assert.equal(await page.inputValue("#address"), address);
  };
  await cell("A1").waitFor();
  const rows = [
    ["地区", "数量", "备注"], ["East", "2", "=1/0"], ["West", "3", "正常"],
    ["East", "4", "正常"], ["East", "无", "正常"],
  ];
  for (const [row, values] of rows.entries()) {
    for (const [col, value] of values.entries()) {
      await go("ABC"[col] + (row + 1));
      await page.fill("#cell-input", value);
      await page.press("#cell-input", "Enter");
    }
  }
  await page.waitForFunction(() => document.querySelector('[data-cell="C2"]')?.textContent === "#DIV/0!");

  await page.click('[data-group="chart"]');
  await go("E2");
  const noteEditor = page.locator(".sheet-note-dialog textarea");
  const confirmNote = () => page.click('.sheet-note-dialog button[value="ok"]');
  const noteTitle = (title) => page.waitForFunction((value) =>
    document.querySelector('[data-cell="E2"]')?.title === value, title);
  await page.click("#sheet-note");
  await noteEditor.fill("第一次核对\n保留换行");
  await confirmNote();
  await noteTitle("批注 · 我 · 第一次核对\n保留换行");
  assert.equal(await cell("E2").textContent(), "");
  assert.equal(await cell("E2").evaluate(el => getComputedStyle(el, "::before").backgroundColor),
    "rgb(204, 43, 54)");
  assert((await page.textContent("#sheet-info")).includes("第一次核对"));
  await page.click("#sheet-note");
  assert.equal(await noteEditor.inputValue(), "第一次核对\n保留换行");
  await noteEditor.fill("不保存");
  await noteEditor.press("Escape");
  await page.click("#sheet-note");
  assert.equal(await noteEditor.inputValue(), "第一次核对\n保留换行");
  await noteEditor.fill("复核完成");
  await confirmNote();
  await noteTitle("批注 · 我 · 复核完成");
  await page.click("#delete-note");
  await noteTitle("");
  assert.equal(await page.isEnabled("#delete-note"), false);
  await page.click("#panel-undo");
  await noteTitle("批注 · 我 · 复核完成");
  await page.click("#panel-undo");
  await noteTitle("批注 · 我 · 第一次核对\n保留换行");
  await page.click("#panel-undo");
  await noteTitle("");
  await page.click("#panel-redo");
  await noteTitle("批注 · 我 · 第一次核对\n保留换行");

  await page.click('[data-group="analysis"]');
  await go("B2:B4");
  await page.click("#sheet-validation");
  const dialog = page.locator(".sheet-validation-dialog");
  for (const [name,value] of Object.entries({
    formula1:"1",formula2:"4",promptTitle:"数量",prompt:"请填写整数",errorTitle:"数量错误",error:"最多四件",
  })) await dialog.locator('[name="'+name+'"]').fill(value);
  await dialog.locator('[value="save"]').click();
  await dialog.waitFor({state:"detached"});
  assert.match(await page.getAttribute("#sheet-validation","title"),/提示标题「数量」.*错误标题「数量错误」.*最多四件/);
  await go("B2");
  await page.fill("#cell-input","8");
  await page.press("#cell-input","Enter");
  assert.equal(await page.inputValue("#cell-input"),"2");
  await page.locator(".grid-view").evaluate(grid => {
    const data = new DataTransfer();
    data.setData("text/plain", "3\n10");
    grid.dispatchEvent(new ClipboardEvent("paste",{ clipboardData:data, bubbles:true, cancelable:true }));
  });
  assert.equal(await cell("B2").textContent(),"2");
  assert.equal(await cell("B3").textContent(),"3");
  await page.click("#panel-undo");
  assert.equal(await page.getAttribute("#sheet-validation","title"),"当前单元格没有验证条件");
  await page.click("#panel-redo");
  assert.match(await page.getAttribute("#sheet-validation","title"),/最多四件/);
  await page.click('[data-group="rules"]');
  await page.fill("#rule-color", "#67cad1");
  const checks = [
    ["greaterThan", "B2:B4", "3", "", "B4"],
    ["greaterThanOrEqual", "B2:B4", "3", "", "B3 B4"],
    ["lessThan", "B2:B4", "3", "", "B2"],
    ["lessThanOrEqual", "B2:B4", "3", "", "B2 B3"],
    ["equal", "A2:A5", "East", "", "A2 A4 A5"],
    ["notEqual", "A2:A5", "East", "", "A3"],
    ["between", "B2:B4", "2", "3", "B2 B3"],
    ["notBetween", "B2:B4", "2", "3", "B4"],
    ["containsText", "A2:A5", "as", "", "A2 A4 A5"],
    ["notContainsText", "A2:A5", "as", "", "A3"],
    ["beginsWith", "A2:A5", "W", "", "A3"],
    ["endsWith", "A2:A5", "ast", "", "A2 A4 A5"],
    ["expression", "B2:B4", "=B2>3", "", "B4"],
    ["containsErrors", "C2:C5", "", "", "C2"],
    ["notContainsErrors", "C2:C5", "", "", "C3 C4 C5"],
    ["aboveAverage", "B2:B4", "", "", "B4"],
    ["belowAverage", "B2:B4", "", "", "B2"],
    ["duplicateValues", "A2:A5", "", "", "A2 A4 A5"],
    ["uniqueValues", "A2:A5", "", "", "A3"],
    ["top10", "B2:B4", "1", "", "B4"],
    ["bottom10", "B2:B4", "1", "", "B2"],
    ["bars", "B2:B4", "", "", "B2 B3 B4"],
    ["scale", "B2:B4", "", "", "B2 B3 B4"],
  ];
  for (const [kind, range, first, second, expected] of checks) {
    await go(range);
    if (kind === "bars" || kind === "scale") {
      await page.click("#rule-" + kind);
    } else {
      assert.equal(await page.locator('#rule-type option[value="' + kind + '"]').count(), 1, kind);
      await page.selectOption("#rule-type", kind);
      assert.equal(await page.isVisible("#threshold"), !!first, kind);
      assert.equal(await page.isVisible("#maximum"), !!second, kind);
      if (first) await page.fill("#threshold", first);
      if (second) await page.fill("#maximum", second);
      await page.click("#apply-rule");
    }
    const property = kind === "bars" ? "backgroundImage" : "backgroundColor";
    await page.waitForFunction((prop) =>
      [...document.querySelectorAll("[data-cell]")].some((el) => el.style[prop]), property);
    const highlighted = await page.locator("[data-cell]").evaluateAll((cells, prop) =>
      cells.filter((el) => el.style[prop]).map((el) => el.dataset.cell), property);
    assert.deepEqual(highlighted, expected.split(" "), kind);
    if (kind === "greaterThan")
      assert.equal(await cell("B4").evaluate(el => el.style.backgroundColor), "rgb(103, 202, 209)");
    await page.click("#clear-rule");
    await page.waitForFunction((prop) =>
      [...document.querySelectorAll("[data-cell]")].every((el) => !el.style[prop]), property);
  }

  await page.click('[data-group="analysis"]');
  await go("D2");
  await page.fill("#cell-input", "=SUBTOTAL(9,B2:B5)");
  await page.press("#cell-input", "Enter");
  const subtotal = (value) => page.waitForFunction((expected) =>
    document.querySelector('[data-cell="D2"]')?.textContent === expected, value);
  await subtotal("9");
  await go("A1:B5");
  await page.fill("#filter-value", "East");
  await page.click("#apply-filter");
  await subtotal("6");
  assert.equal(await cell("A3").count(), 0);
  assert.equal(await cell("A1").textContent(), "地区");
  assert.equal(await cell("A4").textContent(), "East");
  await page.click("#panel-undo");
  await subtotal("9");
  assert.equal(await cell("A3").textContent(), "West");
  await page.click("#panel-redo");
  await subtotal("6");
  await page.selectOption("#filter-column","1");
  await page.selectOption("#filter-kind","compare");
  await page.fill("#filter-value","<=2");
  await page.click("#apply-filter");
  await subtotal("2");
  assert.equal(await cell("A3").count(),0);
  assert.equal(await cell("A4").count(),0);
  await page.click("#remove-filter");
  await subtotal("6");
  await page.click("#clear-filter");
  await subtotal("9");
  assert.equal(await page.isEnabled("#clear-filter"), false);
  assert.equal(await cell("A3").textContent(), "West");
  // Date groups, formatting results and icon sets all participate in filtering.
  for (const [index, value] of ["日期","2026-01-02","2026-02-03","2026-01-04","2026-02-05"].entries()) {
    await go("F" + (index + 1));
    await page.fill("#cell-input",value);
    await page.press("#cell-input","Enter");
  }
  await go("F1:F5");
  await page.selectOption("#filter-kind","date");
  await page.fill("#filter-value","2026-01");
  await page.click("#apply-filter");
  await subtotal("6");
  assert.equal(await cell("F3").count(),0);
  await page.click("#clear-filter");
  await subtotal("9");
  await page.click('[data-group="rules"]');
  await go("B2:B4");
  await page.click("#rule-icons");
  await page.waitForFunction(() => document.querySelector('[data-cell="B4"]')?.dataset.icon === "↑");
  await page.click('[data-group="analysis"]');
  await go("B1:B5");
  await page.selectOption("#filter-kind","icon");
  await page.selectOption("#filter-icon","3Arrows:0");
  await page.click("#apply-filter");
  await subtotal("2");
  assert.equal(await cell("A4").count(),0);
  await page.click("#clear-filter");
  await subtotal("9");
  await page.click('[data-group="rules"]');
  await go("B2:B4");
  await page.click("#clear-rule");
  await page.selectOption("#rule-type","lessThan");
  await page.fill("#threshold","3");
  await page.click("#apply-rule");
  await page.click('[data-group="analysis"]');
  await go("B1:B5");
  await page.selectOption("#filter-kind","fill");
  await page.fill("#filter-color","#67cad1");
  await page.click("#apply-filter");
  await subtotal("2");
  assert.equal(await cell("A4").count(),0);
  await page.click("#clear-filter");
  await subtotal("9");
  const totals = { sum: 9, count: 4, countNums: 3, min: 2, max: 4, average: 3, product: 24 };
  for (const [operation, total] of Object.entries(totals)) {
    await go("A1:B5");
    assert.equal(await page.locator('#pivot-function option[value="' + operation + '"]').count(), 1);
    await page.selectOption("#pivot-function", operation);
    await page.click("#make-pivot");
    await page.waitForFunction(() => document.querySelector('[data-cell="A4"]')?.textContent === "总计");
    assert.equal(await cell("B4").textContent(), String(total), operation);
    assert.equal(await page.isEnabled("#refresh-pivot"), true);
    await page.click("#panel-undo");
    await page.waitForFunction(() => document.querySelector('[data-cell="B5"]')?.textContent === "无");
  }
  // Use a non-default field order, with a column grouping and a sum.
  for (const [ref, value] of [["C2","周一"], ["C3","周二"], ["C4","周一"], ["C5","周二"]]) {
    await go(ref);
    await page.fill("#cell-input", value);
    await page.press("#cell-input", "Enter");
  }
  await go("A1:C5");
  await page.selectOption("#pivot-row", "2");
  await page.selectOption("#pivot-column","0");
  await page.selectOption("#pivot-value","1");
  await page.selectOption("#pivot-function","sum");
  await page.click("#make-pivot");
  await page.waitForFunction(() => !document.querySelector("#refresh-pivot").disabled);
  const expected = { A2:"备注", B2:"East", C2:"West", A3:"周一", A4:"周二", B3:"6", C4:"3", A5:"总计", D5:"9" };
  for (const [ref, value] of Object.entries(expected)) assert.equal(await cell(ref).textContent(), value, ref);
  await page.click("#pivot-slicer");
  const design = page.locator(".sheet-pivot-dialog");
  await design.getByRole("button",{name:"周一",exact:true}).click();
  await design.locator('[value="ok"]').click();
  await design.waitFor({state:"detached"});
  await page.waitForFunction(() => document.querySelector('[data-cell="A4"]')?.textContent === "总计");
  assert.equal(await cell("C4").textContent(),"6");
  await page.click("#panel-undo");
  await page.waitForFunction(() => document.querySelector('[data-cell="D5"]')?.textContent === "9");
  await page.click("#design-pivot");
  await design.locator('[data-axis="value"] > button').click();
  const last = design.locator('[data-axis="value"] > div').last();
  await last.locator("select").first().selectOption("1");
  await last.locator("select").last().selectOption("average");
  await design.locator('[value="ok"]').click();
  await design.waitFor({state:"detached"});
  await page.waitForFunction(() => document.querySelector('[data-cell="A6"]')?.textContent === "总计");
  assert.equal(await cell("F6").textContent(),"9");
  assert.equal(await cell("G6").textContent(),"3");
  console.log("Verified notes, stop validation, conditional formats, combined filtering, pivot measures and slicers");
}
