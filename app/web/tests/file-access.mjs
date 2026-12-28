import { switchDocument } from "./support.mjs";
import assert from "node:assert/strict";

// Use real origin-private files. Only the user-facing picker and permission
// prompts are substituted, so every editor has to write a readable file.
export async function fileAccess(page, url) {
  await page.goto(url + "?app=text");
  await page.locator("#paper .sheet canvas").first().waitFor();
  await page.evaluate(async () => {
    const dir = await navigator.storage.getDirectory();
    window.showSaveFilePicker = async ({suggestedName}) => {
      if (window.cancelSave) throw new DOMException("cancel", "AbortError");
      window.out = await dir.getFileHandle(suggestedName, {create:true});
      return window.out;
    };
    window.showOpenFilePicker = async () => [{
      kind:"file", name:window.out.name,
      getFile:() => window.out.getFile(),
      queryPermission:async () => "prompt",
      requestPermission:async () => window.refuseWrite ? "denied" : "granted",
      async createWritable() {
        const stream = await window.out.createWritable();
        window.writes++;
        return stream;
      }
    }];
    window.writes = 0;
  });
  const file = async action => {
    await page.click("#files");
    await page.click('[data-file="' + action + '"]');
    await page.locator("#download:enabled").waitFor();
  };
  for (const [kind, ext, other] of [["text","docx","odt"],["sheet","xlsx","ods"],["slide","pptx","odp"]]) {
    await switchDocument(page, kind);
    await file("example");
    await page.fill("#name", "原件");
    await page.selectOption("#formats", ext);
    await file("save-as");
    await page.locator("#write:visible").waitFor();
    assert.equal(await page.evaluate(() => window.out.name), "原件." + ext);
    await file("new");
    assert(!await page.isVisible("#write"));
    await file("open");
    await page.waitForFunction(() => document.querySelector("#name").value === "原件" && !document.querySelector("#write").hidden);
    await page.selectOption("#formats", other);
    const before = await page.evaluate(() => window.writes);
    await page.click("#write");
    await page.locator("#download:enabled").waitFor();
    assert.equal(await page.evaluate(() => window.writes), before + 1);
    assert.equal(await page.evaluate(async ext => {
      const data = await (await window.out.getFile()).arrayBuffer();
      return new TextDecoder().decode(data).includes("[Content_Types].xml") && window.out.name.endsWith("." + ext);
    }, ext), true);
    await page.evaluate(() => { window.cancelSave = true; });
    await file("save-as");
    assert.match(await page.getAttribute("#write", "title"), new RegExp("原件\\." + ext));
    await page.evaluate(() => { window.cancelSave = false; window.refuseWrite = true; });
    const copy = page.waitForEvent("download");
    await page.keyboard.press("Control+s");
    assert.equal((await copy).suggestedFilename(), "原件." + ext);
    await page.evaluate(async () => {
      window.refuseWrite = false;
      const writer = await window.out.createWritable();
      await writer.write("another change");
      await writer.close();
    });
    const extra = page.waitForEvent("download");
    await file("write");
    await extra;
    assert.equal(await page.evaluate(async () => (await window.out.getFile()).text()), "another change");
    assert.equal(await page.evaluate(() => window.writes), before + 1);
  }
  console.log("Verified file handles, original formats, cancelled Save As, denied permission and external edits");
}
