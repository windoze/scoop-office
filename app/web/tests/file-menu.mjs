import { switchDocument } from "./support.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function fileMenu(page, url) {
  const menu = async action => {
    await page.click("#files");
    await page.click('[data-file="' + action + '"]');
    assert(!await page.isVisible("#fileMenu"));
  };
  const ready = name => page.waitForFunction(value =>
    document.querySelector("#name").value === value && !document.querySelector("#download").disabled, name);
  await page.goto(url + "?app=text");
  await page.locator("#paper .sheet canvas").first().waitFor();
  // Exercise the input fallback even when Chromium has the file system API.
  await page.evaluate(() => { window.showOpenFilePicker = undefined; });
  for (const [kind, ext, title] of [["text", "docx", "文档"], ["sheet", "xlsx", "工作簿"], ["slide", "pptx", "演示文稿"]]) {
    await switchDocument(page, kind);
    const sample = await page.inputValue("#name");
    await menu("new");
    await ready("未命名" + title);
    if (kind === "text") assert.match(await page.textContent("#chars"), /^\s*0 /);
    if (kind === "sheet") assert.equal(await page.textContent('[data-cell="A1"]'), "");
    if (kind === "slide") assert.equal(await page.locator("[data-thumb]").count(), 1);
    const extension = await page.inputValue("#formats");
    const [copy] = await Promise.all([page.waitForEvent("download"), menu("write")]);
    assert.equal(copy.suggestedFilename(), "未命名" + title + "." + extension);
    const contents = await readFile(await copy.path());
    assert.ok(contents.length > 0);
    const openedCopy = page.waitForEvent("filechooser");
    await menu("open");
    await (await openedCopy).setFiles({ name:"副本." + extension, mimeType:"application/octet-stream", buffer:contents });
    await ready("副本");
    assert.equal(await page.getAttribute("body", "data-family"), kind);
    assert.equal(await page.inputValue("#formats"), extension);
    await menu("example");
    await ready(sample);
    if (kind === "text") {
      await page.click("#scale");
      await page.click("#larger");
      assert.equal(await page.textContent("#scale"), "110%");
      await page.click("#smaller");
      assert.equal(await page.textContent("#scale"), "100%");
      await page.click("#fit");
      assert.equal(await page.getAttribute("#fit", "aria-pressed"), "true");
      await page.click("#whole-page");
      assert.equal(await page.getAttribute("#fit", "aria-pressed"), "false");
    }
    if (kind === "sheet") {
      await page.click("#mode");
      for (const name of ["工作记录","建设预算"]) {
        const tab = page.locator(".book-tabs").getByText(name, {exact:true});
        await tab.click();
        assert.equal(await tab.getAttribute("aria-pressed"), "true");
      }
      await page.click("#mode");
    }
    await page.fill("#name", title + "样本");
    await page.selectOption("#formats", ext);
    const downloaded = page.waitForEvent("download");
    await page.click("#files");
    const exportAction = page.getByRole("button", { name:"下载 " + ext.toUpperCase(), exact:true });
    assert.equal(await exportAction.count(), 1);
    await exportAction.click();
    const file = await downloaded;
    assert.equal(file.suggestedFilename(), title + "样本." + ext);
    const buffer = await readFile(await file.path());
    assert.equal(buffer.subarray(0, 2).toString(), "PK");
    for (const action of ["open", "toolbar"]) {
      const choosing = page.waitForEvent("filechooser");
      if (action === "open") await menu(action);
      else await page.click("#open");
      const basename = title + "-" + action;
      await (await choosing).setFiles({name:basename + "." + ext, mimeType:"application/octet-stream", buffer});
      await ready(basename);
      assert.equal(await page.inputValue("#formats"), ext);
      assert.equal(await page.getAttribute("body", "data-family"), kind);
    }
    // Reselecting the active workspace keeps its loaded file.
    await switchDocument(page, kind);
    assert.equal(await page.inputValue("#name"), title + "-toolbar");
  }
  await page.click("#go-home");
  assert(await page.isVisible("#home"));
  console.log("Verified new, example, rename, menu export and both file choosers in each editor");
}
