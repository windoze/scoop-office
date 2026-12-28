import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function sheetRibbon(page, url) {
  await page.goto(url);
  // The grid batches DOM updates in its next animation frame.
  const painted = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
  const click = async selector => { await page.click(selector); await painted(); };
  await click('[data-new="sheet"]');
  const cell = ref => page.locator('[data-cell="' + ref + '"]');
  const tab = name => page.click('[data-group="' + name + '"]');
  const field = async (selector, text) => {
    await page.fill(selector, text);
    await page.press(selector, "Enter");
    await painted();
  };
  const go = position => field("#address", position);
  const waitText = (addr, value) => page.waitForFunction(([ref, expected]) =>
    document.querySelector('[data-cell="' + ref + '"]')?.textContent === expected, [addr,value]);
  const css = async (ref, property) => {
    await painted();
    // The calculation worker can replace the grid between locating a cell
    // and evaluating its styles. Read both in the same browser task.
    return page.evaluate(([ref, key]) => getComputedStyle(
      document.querySelector('[data-cell="' + ref + '"]'))[key], [ref, property]);
  };
  const clipboard = action => page.click('[data-clipboard="' + action + '"]');
  const copy = text => page.evaluate(value => navigator.clipboard.writeText(value), text);
  const undo = () => page.click("#panel-undo");
  const redo = () => page.click("#panel-redo");
  await cell("A1").waitFor();
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  await cell("A1").click();
  await copy("地区\t一月\t二月\n北\t10\t15\n南\t20\t30\n东\t40\t60");
  await clipboard("粘贴");
  await waitText("C4", "60");
  await click("#select-used");
  assert.equal(await page.inputValue("#address"), "A1:C4");
  await go("B2");
  await clipboard("复制");
  await page.waitForFunction(async () => (await navigator.clipboard.readText()) === "10");
  await clipboard("剪切");
  await waitText("B2", "");
  await go("E2");
  await clipboard("粘贴");
  await waitText("E2", "10");
  await undo();
  await undo();
  await waitText("B2", "10");
  await redo();
  await waitText("B2", "");
  await undo();
  await go("B2");
  await click("#clear-cells");
  await waitText("B2", "");
  await undo();
  await waitText("B2", "10");
  await go("B2");
  for (const [prop, attr, expected] of [["bold","fontWeight","650"],["italic","fontStyle","italic"],
    ["underline","textDecorationLine","underline"],["strike","textDecorationLine","line-through"]]) {
    await click('[data-property="' + prop + '"]');
    assert((await css("B2", attr)).includes(expected), prop);
  }
  await page.fill(".sheet-size", "18");
  await page.press(".sheet-size", "Tab");
  assert.equal(await css("B2", "fontSize"), "24px");
  await page.fill('[aria-label="字体颜色"]', "#12ab34");
  assert.equal(await css("B2", "color"), "rgb(18, 171, 52)");
  await page.fill('[aria-label="单元格填充"]', "#45bc67");
  assert.equal(await css("B2", "backgroundColor"), "rgb(69, 188, 103)");
  for (const align of ["center","left","right"]) {
    await click('[data-align="' + align + '"]');
    assert.equal(await css("B2", "textAlign"), align);
  }
  await click("#percent");
  assert.match(await cell("B2").textContent(), /%/);
  await tab("cell");
  for (const [value, align] of [["top","flex-start"],["center","center"],["bottom","flex-end"]]) {
    await click('[data-vertical="' + value + '"]');
    assert.equal(await cell("B2").evaluate(n => n.style.justifyContent), align);
  }
  await click("#clear-fill");
  assert.notEqual(await css("B2","backgroundColor"), "rgb(69, 188, 103)");
  for (const kind of ["all","none","bottom","outline"]) {
    await click('[data-edge="' + kind + '"]');
    assert.equal(await cell("B2").evaluate(n => !!n.style.borderBottom), kind !== "none");
  }
  await click('[data-property="wrap"]');
  assert.equal(await css("B2","whiteSpace"), "pre-wrap");
  await click('[data-property="shrink"]');
  assert.notEqual(await css("B2","whiteSpace"), "pre-wrap");
  const inset = parseFloat(await css("B2","paddingRight"));
  await click('[data-indent="1"]');
  assert(parseFloat(await css("B2","paddingRight")) > inset);
  await click('[data-indent="-1"]');
  assert.equal(parseFloat(await css("B2","paddingRight")), inset);
  await click("#reset-style");
  assert.equal(await cell("B2").textContent(), "10");
  assert.equal(await css("B2","fontStyle"), "normal");
  await field("#cell-rotation","-45");
  assert.equal(await cell("B2").locator("span").evaluate(n => n.style.transform), "rotate(45deg)");
  await field("#cell-rotation","0");
  assert.equal(await cell("B2").locator("span").count(), 0);
  await go("F2");
  await field("#cell-input","自动换行内容超过默认列宽后按实际字体重新测量");
  await go("F2");
  const rowHeight = async () => parseFloat(await css("F2", "height"));
  const normal = await rowHeight();
  await click('[data-property="wrap"]');
  const wrapped = await rowHeight();
  assert(wrapped > normal);
  const handle = await page.evaluate(() =>
    document.querySelector('.grid-title[data-row="1"] .sheet-resize.row').getBoundingClientRect().toJSON());
  const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 36, { steps: 4 });
  await page.mouse.up();
  const manual = await rowHeight();
  assert(manual > wrapped);
  // A manually resized row keeps its height until automatic sizing is restored.
  await click('[data-property="wrap"]');
  assert.equal(await rowHeight(), manual);
  await click("#auto-height");
  assert.equal(await rowHeight(), normal);
  await undo();
  assert.equal(await rowHeight(), manual);
  await redo();
  assert.equal(await rowHeight(), normal);
  await click('[data-property="wrap"]');
  assert.equal(await rowHeight(), wrapped);
  await click('[data-property="wrap"]');
  assert.equal(await rowHeight(), normal);
  // The worker can repaint the grid between calls. Measure both elements
  // together so a detached span cannot yield a null or stale bounding box.
  const checkVerticalText = async (transform) => {
    const bounds = await page.evaluate(() => {
      const cell = document.querySelector('[data-cell="F2"]');
      const text = cell.querySelector("span");
      return { cell:cell.getBoundingClientRect().toJSON(), text:text.getBoundingClientRect().toJSON(),
        transform:text.style.transform };
    });
    assert.equal(bounds.transform, transform);
    assert(bounds.cell.height > normal * 2 && bounds.text.width > 0 && bounds.text.height > normal);
    assert(bounds.text.top >= bounds.cell.top && bounds.text.bottom <= bounds.cell.bottom);
  };
  await field("#cell-rotation","90");
  await checkVerticalText("rotate(-90deg)");
  await click("#cell-stacked");
  await checkVerticalText("rotate(0deg)");
  await click("#reset-style");
  await field("#cell-input","");
  await go("B2");
  await tab("chart");
  await click("#sheet-link");
  await page.fill("#payload", "https://example.org/notes");
  await click('#prompt button[value="ok"]');
  assert.equal(await cell("B2").getAttribute("title"), "https://example.org/notes");
  assert.equal(await cell("B2").textContent(), "10");
  await click("#clear-link");
  assert.equal(await cell("B2").getAttribute("title"), null);
  await undo();
  await painted();
  assert.equal(await cell("B2").getAttribute("title"), "https://example.org/notes");
  await redo();
  await go("B2");
  await tab("worksheet");
  const frozenBox = () => page.evaluate(() => document.querySelector('[data-cell="A1"]').getBoundingClientRect().toJSON());
  const origin = await frozenBox();
  await click("#freeze-panes");
  await scrollFrozenGrid(page, painted);
  assert.equal(await page.inputValue("#address"), "B2");
  assert.deepEqual(await frozenBox(), origin);
  await go("S52");
  await page.waitForFunction(() => document.querySelector(".grid-view").scrollTop > 0 &&
    document.querySelector('.grid-view [data-cell="S52"]'));
  assert.deepEqual(await frozenBox(), origin);
  await cell("A1").click();
  assert.equal(await page.inputValue("#address"), "A1");
  await click("#unfreeze");
  assert.equal(await cell("A1").count(), 0);
  await click("#freeze-row");
  assert.equal(await cell("S1").count(), 1);
  assert.equal(await cell("A52").count(), 0);
  await click("#freeze-column");
  assert.equal(await cell("A52").count(), 1);
  assert.equal(await cell("S1").count(), 0);
  await click("#unfreeze");
  await go("A1");
  await go("B2");
  await tab("num");
  await page.fill("#pattern", "0.00");
  await click("#apply-format");
  await waitText("B2", "10.00");
  await click('[data-decimals="1"]');
  await waitText("B2", "10.000");
  await click('[data-decimals="-1"]');
  await waitText("B2", "10.00");
  await tab("calc");
  for (const [fn,result] of Object.entries({SUM:70, AVERAGE:70/3, COUNT:3, MAX:40, MIN:10, PRODUCT:8000, COUNTA:3})) {
    await go("B2:B4");
    await click('[data-fn="' + fn + '"]');
    assert.equal(await page.inputValue("#cell-input"), "=" + fn + "(B2:B4)");
    await page.press("#cell-input","Enter");
    await page.waitForFunction(() => {
      const value = document.querySelector('[data-cell="B5"]')?.textContent;
      return value && !value.startsWith("=");
    });
    const shown = (await cell("B5").textContent()).replaceAll(",","");
    if (fn === "AVERAGE") assert.equal(Math.round(Number(shown) * 100), Math.round(result * 100));
    else assert.equal(Number(shown), result, fn);
    await undo();
  }
  await go("B2:E2");
  await click('[data-fill="right"]');
  await waitText("E2", "10.00");
  await undo();
  await tab("home");
  await go("E5:F5");
  await click("#merge");
  assert.equal(await cell("F5").count(), 0);
  await click("#merge");
  await cell("F5").waitFor();
  await tab("analysis");
  await go("B2:C4");
  await click("#descending");
  assert.equal(Number(await cell("B2").textContent()), 40);
  assert.equal(await cell("C2").textContent(), "60");
  await click("#ascending");
  assert.equal(Number(await cell("B2").textContent()), 10);
  await tab("chart");
  await go("A1:C4");
  const kinds = await page.locator("[data-kind]").evaluateAll(nodes => nodes.map(n => n.dataset.kind));
  for (const kind of kinds) {
    await click('[data-kind="' + kind + '"]');
    assert.equal(await page.locator(".sheet-art svg").count(), 1, kind);
    assert.equal(await page.locator('[data-kind="' + kind + '"]').getAttribute("aria-pressed"), "true");
  }
  await click('[data-kind="column"]');
  await tab("design");
  await page.selectOption("#chart-series","1");
  await click("#chart-secondary");
  // A vertical SVG line has no bounding-box width. Check its painted
  // geometry and stroke directly, including the screen-space orientation.
  const secondary = page.locator('.sheet-art line[data-axis="secondary"]').first();
  await secondary.waitFor({ state: "attached" });
  assert(await page.evaluate(() => {
    const line = document.querySelector('.sheet-art line[data-axis="secondary"]');
    return line.x1.baseVal.value === line.x2.baseVal.value && line.y2.baseVal.value > line.y1.baseVal.value &&
    line.getTotalLength() > 0 && getComputedStyle(line).stroke !== "none" &&
    parseFloat(getComputedStyle(line).strokeWidth) > 0;
  }));
  await page.selectOption("#chart-trend","linear");
  const trend = page.locator('.sheet-art polyline[data-trend="linear"]').first();
  await trend.waitFor({ state: "attached" });
  assert(await page.evaluate(() => {
    const line = document.querySelector('.sheet-art polyline[data-trend="linear"]');
    return line.points.length > 1 && line.getTotalLength() > 0 &&
    Array.from(line.points).every(point => Number.isFinite(point.x) && Number.isFinite(point.y)) &&
    getComputedStyle(line).stroke !== "none" && getComputedStyle(line).strokeDasharray !== "none";
  }));
  await page.selectOption("#chart-trend","");
  await trend.waitFor({ state:"detached" });
  await click("#chart-secondary");
  await secondary.waitFor({ state:"detached" });
  for (const id of ["chart-legend","chart-labels","chart-stacked"]) {
    const before = await page.getAttribute("#" + id, "aria-pressed");
    await click("#" + id);
    assert.notEqual(await page.getAttribute("#" + id, "aria-pressed"), before);
  }
  for (const [id,text] of [["chart-name","月度统计"],["axis-x","区域"],["axis-y","人次"]]) {
    await field("#" + id, text);
    assert((await page.locator(".sheet-art svg").textContent()).includes(text), id);
  }
  await click("#delete-chart");
  assert.equal(await page.locator(".sheet-art").count(), 0);
  await tab("chart");
  await go("E5");
  const chooser = page.waitForEvent("filechooser");
  await click("#sheet-picture");
  await (await chooser).setFiles({ name:"样本.png", mimeType:"image/png",
    buffer:await readFile(new URL("../../../packaging/icon.png", import.meta.url)) });
  await page.locator(".sheet-art img").waitFor();
  await click("#delete-picture");
  await page.locator(".sheet-art img").waitFor({state:"detached"});
  await undo();
  await page.locator(".sheet-art img").waitFor();
  await redo();
  await page.locator(".sheet-art img").waitFor({state:"detached"});

  const worksheet = op => click('[data-worksheet="' + op + '"]');
  const activeTab = page.locator('.book-tabs button[aria-pressed="true"]');
  const expectTabs = async (names, selected) => {
    await page.waitForFunction(([expected, active]) => {
      const tabs = [...document.querySelectorAll(".book-tabs button[aria-pressed]")];
      return tabs.length === expected.length && tabs.every((el, i) =>
        el.textContent === expected[i] && el.getAttribute("aria-pressed") === String(expected[i] === active));
    }, [names, selected]);
    assert.equal(await page.inputValue("#sheet-title"), selected);
  };
  const put = async (address, text) => {
    await go(address);
    await field("#cell-input", text);
  };
  const original = await activeTab.textContent();
  await click('.book-tabs button[title="添加工作表"]');
  await expectTabs([original, "工作表 2"], "工作表 2");
  await waitText("A1", "");
  const sheetTabs = page.locator(".book-tabs");
  await sheetTabs.getByRole("button", { name: original, exact: true }).click();
  await expectTabs([original, "工作表 2"], original);
  await waitText("A1", "地区");
  await sheetTabs.getByRole("button", { name: "工作表 2", exact: true }).click();
  await expectTabs([original, "工作表 2"], "工作表 2");
  await waitText("A1", "");
  await activeTab.dblclick();
  assert.equal(await page.evaluate(() => document.activeElement.id), "sheet-title");
  await field("#sheet-title", "电量");
  await expectTabs([original, "电量"], "电量");
  await page.fill("#sheet-title", "月度电量");
  await worksheet("rename");
  await expectTabs([original, "月度电量"], "月度电量");

  await put("A1", "本年度各地区月度用电量汇总（千瓦时）");
  await go("A1");
  await tab("cell");
  const initialWidth = parseFloat(await css("A1", "width"));
  await click("#auto-width");
  assert(parseFloat(await css("A1", "width")) > initialWidth);
  await undo();
  assert.equal(parseFloat(await css("A1", "width")), initialWidth);

  await put("A2", "45351.5");
  await go("A2");
  await tab("num");
  const shortcuts = [
    ["1", "0.00", "45351.50"],
    ["2", "#,##0.00", "45,351.50"],
    ["3", "¥#,##0.00", "¥45,351.50"],
    ["5", "0.00%", "4535150.00%"],
    ["6", "yyyy-mm-dd", "2024-02-29"],
    ["7", "hh:mm:ss", "12:00:00"],
  ];
  for (const [index, pattern, shown] of shortcuts) {
    await click('[data-format="' + index + '"]');
    assert.equal(await page.inputValue("#number-format"), index);
    assert.equal(await page.inputValue("#pattern"), pattern);
    await waitText("A2", shown);
    assert.equal(await page.inputValue("#cell-input"), "45351.5");
  }

  await put("B2", "10");
  await put("B3", "20");
  await put("B4", "40");
  await tab("home");
  await go("B2:B4");
  await click("#sum");
  assert.equal(await page.inputValue("#cell-input"), "=SUM(B2:B4)");
  await page.press("#cell-input", "Enter");
  await waitText("B5", "70");
  await undo();
  await waitText("B5", "");
  await tab("calc");
  await go("B2:B4");
  await page.selectOption("#insert-function", "MEDIAN");
  assert.equal(await page.inputValue("#cell-input"), "=MEDIAN(B2:B4)");
  await page.press("#cell-input", "Enter");
  await waitText("B5", "20");
  await put("C2", "=B2*2");
  await waitText("C2", "20");
  await go("C2:C4");
  await click('[data-fill="down"]');
  await waitText("C3", "40");
  await waitText("C4", "80");
  await go("C4");
  assert.equal(await page.inputValue("#cell-input"), "=B4*2");

  await tab("worksheet");
  await go("B3");
  await worksheet("insertRows");
  await waitText("B3", "");
  await waitText("B4", "20");
  await waitText("C5", "80");
  await go("C5");
  assert.equal(await page.inputValue("#cell-input"), "=B5*2");
  await go("B3");
  await worksheet("deleteRows");
  await waitText("B3", "20");
  await waitText("C4", "80");
  await go("B3");
  await worksheet("insertColumns");
  await waitText("B3", "");
  await waitText("C3", "20");
  await waitText("D4", "80");
  await go("D4");
  assert.equal(await page.inputValue("#cell-input"), "=C4*2");
  await go("B3");
  await worksheet("deleteColumns");
  await waitText("B3", "20");
  await waitText("C4", "80");
  await go("B5");
  assert.equal(await page.inputValue("#cell-input"), "=MEDIAN(B2:B4)");

  await page.fill("#sheet-title", "电量副本");
  await worksheet("duplicate");
  await expectTabs([original, "月度电量", "电量副本"], "电量副本");
  await waitText("C4", "80");
  await put("B2", "11");
  await waitText("C2", "22");
  await worksheet("moveLeft");
  await expectTabs([original, "电量副本", "月度电量"], "电量副本");
  await waitText("C2", "22");
  await worksheet("moveRight");
  await expectTabs([original, "月度电量", "电量副本"], "电量副本");
  assert.equal(await page.isEnabled('[data-worksheet="moveRight"]'), false);
  await worksheet("remove");
  await expectTabs([original, "月度电量"], "月度电量");
  await waitText("C2", "20");
  await undo();
  await expectTabs([original, "月度电量", "电量副本"], "电量副本");
  await waitText("C2", "22");
  await redo();
  await expectTabs([original, "月度电量"], "月度电量");
  await worksheet("remove");
  await expectTabs([original], original);
  await waitText("A1", "地区");
  assert.equal(await page.isEnabled('[data-worksheet="remove"]'), false);
  console.log("Verified clipboard, number presets, formulas, fill, sorting, charts, images, auto width and height, row, column and sheet tab actions");
}

async function scrollFrozenGrid(page, painted) {
  const viewport = page.locator(".grid-view");
  const { x, y, w, h, vertical, horizontal, gutter, chain } = await viewport.evaluate(grid => {
    grid.scrollTo(0, 0);
    const { x, y } = grid.getBoundingClientRect();
    const style = getComputedStyle(grid);
    return { x, y, w:grid.clientWidth, h:grid.clientHeight, gutter:style.scrollbarGutter,
      vertical:grid.offsetWidth - grid.clientWidth, horizontal:grid.offsetHeight - grid.clientHeight,
      chain:style.overscrollBehavior };
  });
  assert(vertical > 0 && horizontal > 0);
  assert.equal(gutter, "stable");
  assert.equal(chain, "contain");
  const drag = async (x, y, endX, endY) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(endX, endY, { steps:8 });
    await page.mouse.up();
    await painted();
  };
  const right = x + w + vertical / 2, bottom = y + h + horizontal / 2;
  await drag(right, y + 20, right, y + h / 3);
  assert(await viewport.evaluate(g => g.scrollTop > 0 && g.scrollLeft === 0));
  await drag(x + 20, bottom, x + w / 3, bottom);
  const [left, top] = await viewport.evaluate(g => [g.scrollLeft, g.scrollTop]);
  assert(left > 0 && top > 0);
  await page.mouse.move(x + w / 2, y + h / 2);
  await page.mouse.wheel(180, 240);
  await page.waitForFunction(([left, top]) => {
    const grid = document.querySelector(".grid-view");
    return grid.scrollLeft > left && grid.scrollTop > top;
  }, [left, top]);
  await painted();
}
