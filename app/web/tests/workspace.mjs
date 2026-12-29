import { switchDocument } from "./support.mjs";
import { readFile } from "node:fs/promises";
export default async (page) => {
  // Run in an empty directory. The test saves a copy of every generated file here.
  const errors = [],
    verified = [];
  const onError = (error) => errors.push(error.message);
  page.on("pageerror", onError);
  const locator = (selector) => page.locator(selector);
  const click = (selector) => locator(selector).click();
  const check = (value, message) => {
    if (!value) throw new Error(message);
  };
  const wait = (predicate, data) => page.waitForFunction(predicate, data);
  const ready = () =>
    wait(() => {
      const generation = document.getElementById("paper").dataset.generation;
      return document.querySelector('.sheet[data-raster="' + generation + '-final"] canvas')?.width;
    });
  const dirty = async (expected) =>
    check(
      (await page.title()).startsWith("• ") === expected,
      "Wrong dirty indicator for " + (await page.title())
    );
  const selected = () => locator("#formats").inputValue();
  const roundTrips = async (extensions, assertOpen) => {
    for (const ext of extensions) {
      await locator("#formats").selectOption(ext);
      const download = page.waitForEvent("download");
      await click("#download");
      const file = await download;
      check(file.suggestedFilename().endsWith("." + ext), "Wrong extension: " + ext);
      await wait(() => !document.querySelector("#download").disabled);
      await dirty(false);
      await file.saveAs("office-check-" + ext + "." + ext);
    }
    for (const ext of extensions) {
      await locator("#source").setInputFiles("office-check-" + ext + "." + ext);
      await wait(
        (ext) =>
          document.querySelector("#name").value === "office-check-" + ext &&
          !document.querySelector("#status").textContent.includes("正在"),
        ext
      );
      check((await selected()) === ext, "Wrong format after opening " + ext);
      await assertOpen(ext);
      verified.push(ext);
    }
  };
  const activate = (key) => switchDocument(page, key);
  const cell = (name) => '[data-cell="' + name + '"]';
  const amount = (n) =>
    wait((n) => Number(document.querySelector('[data-cell="E3"]')?.textContent.replace(/,/g, "")) === n, n);
  const label = (text) => locator(".sl-frame").getByText(text, { exact: true });
  await page.evaluate(() => {
    window.onbeforeunload = null;
  });
  await page.reload();
  await ready();
  const originalLength = +(await locator("#chars").innerText()).replace(/\D/g, "");
  await locator("#ime").focus();
  await page.keyboard.press("Control+a");
  await wait(() => !document.getElementById("selected-count").hidden);
  await page.keyboard.insertText("本地编辑验收");
  await wait(() => document.getElementById("paper").dataset.generation === "2");
  await ready();
  const count = async () => +(await locator("#chars").innerText()).replace(/[^0-9]/g, "");
  check((await count()) === 6, "Text edit");
  // History is independent of the selected ribbon tab. Wait for the
  // actual rendered generation, not just the worker acknowledging input.
  const history = async (trigger, n) => {
    const previous = await locator("#paper").getAttribute("data-generation");
    await trigger();
    await wait((g) => document.querySelector("#paper").dataset.generation !== g, previous);
    await ready();
    check((await count()) === n, "Wrong text history");
    await dirty(n !== originalLength);
  };
  await locator("#tabs button").nth(1).click();
  check(await locator("#panel-redo").isDisabled(), "Unexpected redo before undo");
  await history(() => click("#panel-undo"), originalLength);
  await history(() => click("#panel-redo"), 6);
  await history(() => page.keyboard.press("Control+z"), originalLength);
  await history(() => page.keyboard.press("Control+Shift+z"), 6);
  const textPort = await page.evaluateHandle(async () => {
    const { connectText } = await import(document.querySelector('script[src$="/editor.mjs"]').src);
    return connectText({ actor: "proof", instance: "typos" }, { from: 6, to: 12, suggest: true, review: true });
  });
  const proof = await textPort.evaluate(async (p) => {
    const read = await p.read(),
      ref = await p.find("编辑"),
      writes = [{ ref, text: "共同编辑" }];
    const preview = await p.preview(writes),
      geometry = await p.geometry(ref),
      compare = await p.compare(writes);
    const { isolated, png } = await p.image(ref);
    const pending = await p.suggest(1, writes),
      accepted = await p.accept(1),
      repeat = await p.suggest(1, writes);
    return {
      read,
      ref,
      preview,
      geometry,
      compare,
      pending,
      accepted,
      repeat,
      isolated,
      image: png?.[0],
      reviews: p.reviews().events.length,
      final: await p.read(),
      events: await p.events(read.revision),
    };
  });
  check(
    proof.isolated &&
      proof.image === 137 &&
      proof.reviews === 1 &&
      proof.read.text === "编辑" &&
      proof.preview.code === "Preview" &&
      proof.geometry.boxes?.length &&
      proof.compare.after?.boxes?.length,
    "Incorrect scoped layout " + JSON.stringify(proof)
  );
  check(
    proof.pending.code === "PendingReview" &&
      proof.accepted.code === "Accepted" &&
      proof.repeat.replayed &&
      proof.final.text === "共同编辑" &&
      proof.events.events?.length === 0,
    "Incorrect scoped acceptance " + JSON.stringify(proof)
  );
  await wait(() => document.querySelector("#chars").textContent.replace(/\D/g, "") === "8");
  await ready();
  await history(() => click("#panel-undo"), 6);
  await click("#mode");
  check(!(await locator("#panel-undo").isVisible()), "Read-only history controls");
  await page.keyboard.press("Control+f");
  await locator("#query").fill("编辑");
  await click("#next");
  await wait(() => document.getElementById("found").textContent === "1 / 1");
  check(!(await locator("#replace-one").isVisible()), "Read-only replacement");
  await click("#dismiss");
  await page.keyboard.press("Control+z");
  check((await count()) === 6, "Read-only undo");
  await click("#mode");
  check((await textPort.evaluate((p) => p.read())).code === "Disconnected", "Text access survived mode change");
  await page.keyboard.press("Control+h");
  await locator("#query").fill("编辑");
  await locator("#replacement").fill("新");
  await click("#next");
  await wait(() => document.getElementById("found").textContent === "1 / 1");
  await history(() => click("#replace-one"), 5);
  await click("#dismiss");
  await history(() => click("#panel-undo"), 6);
  await locator("#tabs button").first().click();
  await roundTrips(["docx", "doc", "odt", "wps"], async (ext) => {
    await ready();
    check((await count()) === 6, "Text length in " + ext);
  });

  const verifyGridScroll = async () => {
    const view = locator(".grid-view");
    const input = await locator("#cell-input").inputValue();
    const position = await view.evaluate((el) => {
      const style = getComputedStyle(el);
      return [
        style.overflowX,
        style.overflowY,
        el.scrollWidth > el.clientWidth,
        el.scrollHeight > el.clientHeight,
        style.scrollbarWidth,
      ];
    });
    check(
      position.slice(0, 4).join() === "auto,auto,true,true" && position[4] !== "none",
      "System scrollbars unavailable on the worksheet"
    );
    await view.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollHeight));
    await wait(() => {
      const grid = document.querySelector(".grid-view"),
        corner = grid.querySelector(".corner");
      return (
        grid.scrollTop > 0 &&
        grid.scrollLeft > 0 &&
        Math.abs(corner.offsetLeft - grid.scrollLeft) < 1 &&
        Math.abs(corner.offsetTop - grid.scrollTop) < 1 &&
        !grid.querySelector('[data-cell="C3"]')
      );
    });
    check(
      (await locator("#address").inputValue()) === "C3" &&
        (await locator("#cell-input").inputValue()) === input,
      "Scrolling changed the selection or value"
    );
    await view.evaluate((el) => el.scrollTo(0, 0));
    await wait(() => document.querySelector('[data-cell="C3"]'));
    await dirty(false);
  };
  await click("#whole-page");
  check((await locator("#whole-page").getAttribute("aria-pressed")) === "true", "Fit whole page");
  await click("#scale");
  await activate("sheet");
  const region = async (address) => {
    await locator("#address").fill(address);
    await locator("#address").press("Enter");
  };
  const tab = (name) => click('[data-group="' + name + '"]');
  const render = (cell, text) =>
    wait(
      ([id, value]) => document.querySelector('[data-cell="' + id + '"]')?.textContent === value,
      [cell, text]
    );
  const undo = async (n) => {
    for (let i = 0; i < n; i++) await click("#panel-undo");
  };
  const wb = await page.evaluateHandle(async () => {
    const { connectWorkbook } = await import(document.querySelector('script[src$="/editor.mjs"]').src);
    const port = connectWorkbook(
      { actor: "planner" },
      { scope: [{ sheet: 1, range: [2, 1, 13, 3] }], review: true, suggest: true }
    );
    const cells = [
      { sheet: 1, row: 11, column: 1, kind: "formula", value: "C3*2", style: 2 },
      { sheet: 1, row: 11, column: 2, kind: "text", value: "已校验" },
    ];
    const read = () => port.read({ sheet: 1, range: [2, 2, 2, 2] });
    return { port, cells, read };
  });
  const initialJob = await wb.evaluate(async ({ port, cells, read }) => {
    const base = read().revision;
    const preview = await port.preview(base, cells);
    const restricted = await port.preview(base, [{ ...cells[0], value: "A1" }]);
    const proposal = await port.suggest(1, base, cells);
    return { preview, restricted, proposal };
  });
  check(
    initialJob.preview.after?.[0]?.value === "24" &&
      initialJob.proposal.code === "PendingReview" &&
      initialJob.restricted.code === "Forbidden",
    "Workbook forecast " + JSON.stringify(initialJob)
  );
  await dirty(false);
  await region("C3");
  await locator("#cell-input").fill("13");
  await locator("#cell-input").press("Enter");
  await render("C3", "13");
  const checked = await wb.evaluate(async ({ port, cells, read }) => {
    const stale = await port.accept(1);
    const base = read().revision;
    const pending = await port.suggest(2, base, cells);
    const approved = await port.accept(2);
    const replay = await port.suggest(2, base, cells);
    return { stale, pending, approved, replay };
  });
  check(
    checked.stale.reason === "PreconditionFailed" &&
      checked.approved.code === "Accepted" &&
      checked.replay.replayed,
    "Workbook review " + JSON.stringify(checked)
  );
  await render("B12", "26");
  await render("C12", "已校验");
  await undo(1);
  await render("B12", "");
  await render("C12", "");
  await render("C3", "13");
  await undo(1);
  await render("C3", "12");
  await dirty(false);
  await tab("worksheet");
  await locator("#sheet-title").fill("副本 01");
  await click('[data-worksheet="duplicate"]');
  await wait(() => document.querySelector(".book-tabs [aria-pressed=true]")?.textContent === "副本 01");
  await region("C3");
  await click('[data-worksheet="insertRows"]');
  await render("C4", "12");
  await undo(1);
  await render("C3", "12");
  await locator("#sheet-title").fill("副本改名");
  await locator("#sheet-title").press("Enter");
  await wait(() => document.querySelector(".book-tabs [aria-pressed=true]")?.textContent === "副本改名");
  await undo(2);
  await dirty(false);
  await region("A11");
  await locator("#cell-input").fill("=SEQUENCE(2,2,3,2)");
  await locator("#cell-input").press("Enter");
  await render("B12", "9");
  await region("B12");
  await locator("#cell-input").fill("20");
  await locator("#cell-input").press("Enter");
  await render("B12", "9");
  await undo(1);
  await render("B12", "");
  await dirty(false);
  await region("E3:E8");
  await tab("rules");
  await click("#rule-bars");
  await wait(() => document.querySelector('[data-cell="E3"]')?.style.backgroundImage.includes("gradient"));
  await undo(1);
  await wait(() => !document.querySelector('[data-cell="E3"]')?.style.backgroundImage);
  await region("A2:E8");
  await tab("analysis");
  await click("#make-pivot");
  await wait(() => document.querySelector(".book-tabs [aria-pressed=true]")?.textContent === "透视表1");
  await render("A8", "总计");
  await click("#refresh-pivot");
  await wait(() => !document.querySelector("#refresh-pivot").disabled);
  await undo(1);
  if ((await locator(".book-tabs [aria-pressed=true]").innerText()) === "透视表1") await undo(1);
  await dirty(false);
  await region("E3:E8");
  check((await locator("#sheet-info").innerText()).includes("83,740"), "Selection total");
  await tab("num");
  await locator("#number-format").selectOption("3");
  await render("E3", "¥20,160.00");
  await tab("cell");
  await click('[data-edge="outline"]');
  await click('[data-property="wrap"]');
  await wait(() => document.querySelector('[data-cell="E3"]').style.whiteSpace === "pre-wrap");
  check(
    await locator(cell("E3")).evaluate(
      (el) => el.style.borderTopWidth === "1px" && !el.style.borderBottomWidth
    ),
    "Border scope"
  );
  await undo(3);
  await dirty(false);
  await region("B10");
  await locator("#cell-input").fill("=SUM(");
  const [pickStart, pickEnd] = await page.evaluate(() =>
    ["C3", "C5"].map((id) => {
      const { x, y } = document.querySelector('[data-cell="' + id + '"]').getBoundingClientRect();
      return { x, y };
    })
  );
  await page.mouse.move(pickStart.x + 14, pickStart.y + 9);
  await page.mouse.down();
  await page.mouse.move(pickEnd.x + 14, pickEnd.y + 9, { steps: 5 });
  await page.mouse.up();
  check((await locator("#cell-input").inputValue()) === "=SUM(C3:C5", "Drag formula operand");
  await page.keyboard.press("F4");
  check((await locator("#cell-input").inputValue()) === "=SUM(C3:$C$5", "Cycle absolute reference");
  await page.keyboard.insertText(")");
  await locator("#cell-input").press("Enter");
  await render("B10", "21");
  await undo(1);
  await dirty(false);
  await region("B10");
  await locator("#cell-input").fill("2024-02-29");
  await locator("#cell-input").press("Enter");
  await render("B10", "2024-02-29");
  await locator("#cell-input").fill("25%");
  await locator("#cell-input").press("Enter");
  await render("B11", "25%");
  await undo(2);
  await dirty(false);
  await region("B10");
  await locator("#cell-input").fill('=SUMIF(F3:F8,"已确认",E3:E8)');
  await locator("#cell-input").press("Enter");
  await render("B10", "59040");
  await region("B10:B11");
  await page.keyboard.press("Control+d");
  await render("B11", "38880");
  check((await locator("#cell-input").inputValue()).includes("E4:E9"), "Relative fill");
  await undo(2);
  await dirty(false);
  await region("C2:D8");
  await tab("chart");
  await click('[data-kind="line"]');
  await wait(() => document.querySelectorAll(".sheet-chart").length === 2);
  await tab("design");
  await locator("#chart-name").fill("更新后的标题");
  await locator("#chart-name").press("Enter");
  await wait(() => document.querySelector(".sheet-chart.selected")?.textContent.includes("更新后的标题"));
  await tab("chart");
  await click('[data-kind="doughnut"]');
  await wait(() => !!document.querySelector(".sheet-chart.selected path"));
  await tab("design");
  await click("#delete-chart");
  await wait(() => document.querySelectorAll(".sheet-chart").length === 1);
  await undo(4);
  await dirty(false);
  await tab("home");
  await click(cell("C3"));
  await verifyGridScroll();
  const fonts = locator("#panel-tools .family-picker");
  await fonts.selectOption("DejaVu Serif");
  await wait(() => document.querySelector('[data-cell="C3"]').style.fontFamily.includes("DejaVu Serif"));
  await click("#panel-undo");
  await dirty(false);
  await locator("#cell-input").fill("20");
  await page.keyboard.press("Enter");
  await amount(33600);
  await click("#panel-undo");
  await amount(20160);
  await dirty(false);
  await click("#panel-redo");
  await dirty(true);
  await amount(33600);
  await wait(() => document.querySelector(".sheet-chart")?.textContent.includes("33,600"));
  await roundTrips(["xlsx", "xls", "ods", "et"], async (ext) => {
    await amount(33600);
    check(Number(await locator(cell("C3")).innerText()) === 20, "Quantity in " + ext);
  });
  await click("#mode");
  check(!(await locator(".sheet-ribbon").isVisible()), "Read-only spreadsheet tools");
  await click(cell("C3"));
  await verifyGridScroll();
  await page.keyboard.press("Delete");
  await page.keyboard.press("9");
  check(await locator("#cell-input").evaluate((el) => el.readOnly), "Sheet read-only input");
  check((await locator(cell("C3")).innerText()) === "20", "Sheet read-only keyboard");
  await amount(33600);
  await click("#mode");

  await activate("slide");
  const before = "沿河而行",
    after = "沿河而行 · 复核";
  const slideTab = (name) => locator(".sl-tabs").getByText(name, { exact: true }).click();
  const slideAction = (name) => locator(".sl-options").getByText(name, { exact: true }).click();
  await slideTab("表格");
  await slideAction("插入表格");
  await slideAction("添加行");
  await slideAction("添加列");
  check((await locator(".sl-frame .sl-table td").count()) === 9, "Slide table growth");
  await undo(3);
  await slideTab("对象");
  await slideAction("全选对象");
  check((await locator(".sl-frame .sl-selected").count()) > 1, "Slide multiple selection");
  await slideAction("等宽");
  await undo(1);
  await dirty(false);
  await slideTab("对象");
  await page.keyboard.press("Escape");
  await label(before).locator("..").click();
  await page.locator(".sl-tabs").getByText("排列", { exact: true }).click();
  const left = async () =>
    label(before)
      .locator("..")
      .evaluate((n) => n.style.left);
  const initialLeft = await left();
  await page.locator(".sl-options").getByText("水平居中", { exact: true }).click();
  check((await left()) !== initialLeft, "Align object on slide");
  await undo(1);
  check((await left()) === initialLeft, "Undo shape alignment");
  await page.locator(".sl-tabs").getByText("排列", { exact: true }).click();
  await fonts.selectOption("DejaVu Sans Mono");
  check(
    await label(before).evaluate((node) => getComputedStyle(node).fontFamily.includes("DejaVu Sans Mono")),
    "Slide font"
  );
  await click("#panel-undo");
  await dirty(false);
  await label(before).locator("..").dblclick();
  await locator(".sl-edit").fill(after);
  await page.keyboard.press("Control+Enter");
  await label(after).waitFor();
  const fits = () =>
    label(after).evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth);
  check(await fits(), "Edited slide text overflows its shape");
  await click("#panel-undo");
  await label(before).waitFor();
  await dirty(false);
  await click("#panel-redo");
  await dirty(true);
  await label(after).waitFor();
  await locator('#panel-tools input[type="file"]').setInputFiles({
    name: "dot.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    ),
  });
  const pictureReady = () => wait(() => document.querySelector(".sl-frame img")?.naturalWidth === 1);
  await pictureReady();
  await roundTrips(["pptx", "ppt", "odp", "dps"], async (ext) => {
    await label(after).waitFor();
    if (ext === "pptx") check(await fits(), "Text overflow after PPTX export");
    if (ext === "dps") await pictureReady();
  });
  await click("#mode");
  await label(after).locator("..").dblclick();
  await page.keyboard.press("Delete");
  check(!(await locator(".sl-edit").count()) && (await label(after).isVisible()), "Slide read-only");
  await activate("sheet");
  await amount(33600);
  await activate("text");
  await ready();
  check((await count()) === 6 && (await selected()) === "wps", "Lost text session");
  check(await locator("#ime").evaluate((el) => el.readOnly), "Lost read-only mode");
  await click("#mode");
  for (const [ext, target] of [
    ["dpt", "dps"],
    ["ett", "et"],
    ["wpt", "wps"],
  ]) {
    const file = "office-check-" + target + "." + target;
    await locator("#source").setInputFiles({
      name: "template." + ext.toUpperCase(),
      mimeType: "application/octet-stream",
      buffer: await readFile(file),
    });
    await wait(
      (target) =>
        document.querySelector("#name").value === "template - 副本" &&
        document.querySelector("#formats").value === target,
      target
    );
    check(!(await locator('#formats option[value="' + ext + '"]').count()), "Template offered for export");
    if (ext === "dpt") await pictureReady();
    if (ext === "ett") await amount(33600);
    if (ext === "wpt") await ready();
    verified.push(ext);
  }
  page.off("pageerror", onError);
  check(!errors.length, errors.join(", "));
  return { verified, title: await page.title() };
};
