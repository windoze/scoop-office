export default async page => {
  // Run in an empty directory. The test saves a copy of every generated file here.
  const errors = [], verified = [];
  const onError = error => errors.push(error.message);
  page.on("pageerror", onError);
  const locator = selector => page.locator(selector);
  const click = selector => locator(selector).click();
  const check = (value, message) => { if (!value) throw new Error(message); };
  const wait = (predicate, data) => page.waitForFunction(predicate, data, {timeout: 20000});
  const ready = () => wait(() => {
    const generation = document.getElementById("paper").dataset.generation;
    return document.querySelector('.sheet[data-raster="' + generation + '-final"] canvas')?.width;
  });
  const dirty = async expected => check((await page.title()).startsWith("• ") === expected,
    "Wrong dirty indicator for " + await page.title());
  const selected = () => locator("#formats").inputValue();
  const roundTrips = async (extensions, assertOpen) => {
    for (const ext of extensions) {
      await locator("#formats").selectOption(ext);
      const download = page.waitForEvent("download", {timeout: 20000});
      await click("#download");
      const file = await download;
      check(file.suggestedFilename().endsWith("." + ext), "Wrong extension: " + ext);
      await wait(() => !document.querySelector("#download").disabled);
      await dirty(false);
      await file.saveAs("office-check-" + ext + "." + ext);
    }
    for (const ext of extensions) {
      await locator("#source").setInputFiles("office-check-" + ext + "." + ext);
      await wait(ext => document.querySelector("#name").value === "office-check-" + ext &&
        !document.querySelector("#status").textContent.includes("正在"), ext);
      check(await selected() === ext, "Wrong format after opening " + ext);
      await assertOpen(ext);
      verified.push(ext);
    }
  };
  const activate = key => click('[data-app="' + key + '"]');
  const cell = name => '[data-cell="' + name + '"]';
  const amount = n => wait(n => Number(document.querySelector('[data-cell="E3"]')
    ?.textContent.replace(/,/g, "")) === n, n);
  const label = text => locator(".sl-frame").getByText(text, {exact:true});
  await page.evaluate(() => { window.onbeforeunload = null; });
  await page.reload();
  await ready();
  const originalLength = +(await locator("#chars").innerText()).replace(/\D/g, "");
  await locator("#ime").focus();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("本地编辑验收");
  await wait(() => document.getElementById("paper").dataset.generation === "2");
  await ready();
  const count = async () => +(await locator("#chars").innerText()).replace(/[^0-9]/g, "");
  check(await count() === 6, "Text edit");
  // History is independent of the selected ribbon tab. Wait for the
  // actual rendered generation, not just the worker acknowledging input.
  const history = async (trigger, n) => {
    const previous = await locator("#paper").getAttribute("data-generation");
    await trigger();
    await wait(g => document.querySelector("#paper").dataset.generation !== g, previous);
    await ready();
    check(await count() === n, "Wrong text history");
    await dirty(n !== originalLength);
  };
  await locator("#tabs button").nth(1).click();
  check(await locator("#panel-redo").isDisabled(), "Unexpected redo before undo");
  await history(() => click("#panel-undo"), originalLength);
  await history(() => click("#panel-redo"), 6);
  await history(() => page.keyboard.press("Control+z"), originalLength);
  await history(() => page.keyboard.press("Control+Shift+z"), 6);
  await click("#mode");
  check(!await locator("#panel-undo").isVisible(), "Read-only history controls");
  await page.keyboard.press("Control+z");
  check(await count() === 6, "Read-only undo");
  await click("#mode");
  await locator("#tabs button").first().click();
  await roundTrips(["docx","doc","odt","wps"], async ext => {
    await ready();
    check(await count() === 6, "Text length in " + ext);
  });

  await activate("sheet");
  await click(cell("C3"));
  await locator("#cell-input").fill("20");
  await page.keyboard.press("Enter");
  await amount(33600);
  await click("#panel-undo");
  await amount(20160);
  await dirty(false);
  await click("#panel-redo");
  await dirty(true);
  await amount(33600);
  await roundTrips(["xlsx","xls","ods","et"], async ext => {
    await amount(33600);
    check(Number(await locator(cell("C3")).innerText()) === 20, "Quantity in " + ext);
  });
  await click("#mode");
  await click(cell("C3"));
  await page.keyboard.press("Delete");
  await page.keyboard.press("9");
  check(await locator("#cell-input").evaluate(el => el.readOnly), "Sheet read-only input");
  check(await locator(cell("C3")).innerText() === "20", "Sheet read-only keyboard");
  await amount(33600);
  await click("#mode");

  await activate("slide");
  const before = "沿河而行", after = "沿河而行 · 复核";
  await label(before).locator("..").dblclick();
  await locator(".sl-edit").fill(after);
  await page.keyboard.press("Control+Enter");
  await label(after).waitFor();
  const fits = () => label(after).evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth);
  check(await fits(), "Edited slide text overflows its shape");
  await click("#panel-undo");
  await label(before).waitFor();
  await dirty(false);
  await click("#panel-redo");
  await dirty(true);
  await label(after).waitFor();
  await roundTrips(["pptx","ppt","odp","dps"], async ext => {
    await label(after).waitFor();
    if (ext === "pptx") check(await fits(), "Text overflow after PPTX export");
  });
  await click("#mode");
  await label(after).locator("..").dblclick();
  await page.keyboard.press("Delete");
  check(!await locator(".sl-edit").count() && await label(after).isVisible(), "Slide read-only");
  await activate("sheet");
  await amount(33600);
  await activate("text");
  await ready();
  check(await count() === 6 && await selected() === "wps", "Lost text session");
  check(await locator("#ime").evaluate(el => el.readOnly), "Lost read-only mode");
  await click("#mode");
  page.off("pageerror", onError);
  check(!errors.length, errors.join(", "));
  return { verified, title: await page.title() };
}
