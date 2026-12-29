import { switchDocument } from "./support.mjs";
import assert from "node:assert/strict";

// Exercise the real editing worker and download/import paths, including
// pending edits, bylines, immutable cues and undo of a recovery transaction.
export default async function panelHistory(page, url) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const click = id => page.locator("#" + id).click();
  for (const family of ["sheet", "slide"]) {
    const ext = family + "lite";
    const canvas = family === "sheet" ? '[data-cell="A10"]' : ".sl-frame .sl-canvas:not(.sl-template-preview)";
    const title = family === "sheet" ? "预算表" : "项目提案";
    const label = title + "待审";
    const drop = async text => {
      await page.locator(canvas).evaluate((element, value) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.setData("text/plain",value);
        const box = element.getBoundingClientRect();
        element.dispatchEvent(new DragEvent("drop", { bubbles:true, cancelable:true, dataTransfer,
          clientX: box.left + box.width / 3, clientY: box.top + box.height / 2 }));
      }, text);
      await page.waitForFunction(value => document.querySelector("#surface").textContent.includes(value), text);
    };
    await page.goto(url + "?app=" + family);
    await page.locator(canvas).waitFor();
    await click("collab-open");
    await page.locator('[data-commit="C0"]').waitFor();
    assert(!await page.isVisible("#co-invite"));
    assert(!await page.isVisible("#co-division"));
    page.once("dialog", dialog => dialog.accept("林川"));
    await click("co-rename");
    await page.waitForFunction(() => document.querySelector("#co-name").textContent === "林川");
    await drop(title);
    await page.locator('[data-commit="C0"]').click();
    await click("co-cite");
    await page.fill("#co-note", "第一版 " + title);
    await click("co-commit");
    await page.locator('[data-commit="C1"]').waitFor();
    await drop(label);
    const saved = page.waitForEvent("download");
    await click("co-save");
    const file = await saved;
    assert(file.suggestedFilename().endsWith("." + ext));
    const path = "working." + ext;
    await file.saveAs(path);
    await page.waitForFunction(() => !document.querySelector("#download").disabled);
    await page.goto(url + "?app=" + family);
    await page.locator(canvas).waitFor();
    await page.locator("#source").setInputFiles(path);
    await page.waitForFunction(ext => document.querySelector("#formats").value === ext,ext);
    await page.waitForFunction(value => document.querySelector("#surface").textContent.includes(value), label);
    await click("collab-open");
    await page.locator('[data-commit="C1"]').waitFor();
    assert.equal(await page.textContent("#co-name"),"林川");
    assert.match(await page.textContent("#co-pending"), /待提交 1 项/);
    assert((await page.textContent("#co-history")).includes("第一版 " + title));
    await page.locator('[data-commit="C1"]').click();
    await page.locator("#co-preview[open]").waitFor();
    await page.locator("#co-model " + canvas).waitFor();
    assert.equal(await page.locator("#co-address").count(), 1);
    assert.match(await page.inputValue("#co-address"), /^commit:\/\/.+\/C1$/);
    await page.waitForFunction(value => document.querySelector("#co-model").textContent.includes(value),title);
    assert(!(await page.textContent("#co-model")).includes(label));
    assert((await page.textContent("#surface")).includes(label));
    assert.match(await page.textContent("#co-links"), /查看引用/);
    assert(!(await page.textContent("#co-text")).includes(label));
    page.once("dialog", dialog => dialog.accept());
    await click("co-restore");
    await page.waitForFunction(value => !document.querySelector("#surface").textContent.includes(value),label);
    await page.waitForFunction(value => document.querySelector("#surface").textContent.includes(value), title);
    await click("panel-undo");
    await page.waitForFunction(value => document.querySelector("#surface").textContent.includes(value), label);
    await click("panel-redo");
    await page.waitForFunction(value => !document.querySelector("#surface").textContent.includes(value), label);
    await click("co-all");
    await page.locator('[data-commit="C2"]').waitFor();
    await switchDocument(page, "text");
    await page.waitForFunction(() => document.querySelector("#co-head").textContent.endsWith("C0"));
    assert.equal(await page.textContent("#co-name"), "我");
    await switchDocument(page, family);
    await page.locator('[data-commit="C2"]').waitFor();
    // The approving port must not become the author of somebody else's edit.
    const accepted = await page.evaluate(async family => {
      const { connectWorkbook, connectPresentation } =
        await import(document.querySelector('script[src$="/editor.mjs"]').src);
      if (family === "sheet") {
        const port = connectWorkbook({ actor: "ai" }, {
          scope: [{ sheet: 1, range: [2, 1, 13, 3] }], review: true, suggest: true
        });
        const { revision } = port.read({ sheet: 1, range: [2, 2, 2, 2] });
        await port.suggest(1, revision, [{ sheet: 1, row: 11, column: 2, kind: "text", value: "资料已核对" }]);
        return (await port.accept(1)).code === "Accepted";
      }
      const writer = connectPresentation({ actor: "ai", instance: "proposal" }, { suggest: true });
      const reviewer = connectPresentation({ actor: "reviewer", instance: "approval" },
        { write: true, review: true });
      const { document: doc, revision } = writer.snapshot();
      const proposal = writer.suggest(1, revision, [
        { slide: doc.slides[0].uid, field: "notes", value: "资料已核对" }
      ]);
      return reviewer.accept(1, proposal.proposal.id).applied;
    }, family);
    assert(accepted);
    await click("co-ai-commit");
    await page.locator('[data-commit="C3"]').waitFor();
    assert.match(await page.textContent('[data-commit="C3"]'), /AI 助手/);
    console.log("Verified " + ext + " draft, bylines, reference, restore, undo and redo");
  }
  assert.deepEqual(errors, []);
}
