import { switchDocument } from "./support.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";

// SkPDF can paint the sample's "FIELD NOTES / 01" correctly while its
// localized digits map to U+0000 on copy. Check the actual font maps.
function checkSlideText(pdf) {
  const maps = [...pdf.matchAll(/\/ToUnicode\s+(\d+)\s+0\s+R/g)];
  assert(maps.length, "Missing slide text maps");
  for (const [, id] of maps) {
    const start = pdf.indexOf("\n" + id + " 0 obj");
    const data = pdf.indexOf("stream\n", start);
    assert(start >= 0 && data > start);
    const dict = pdf.slice(start, data);
    const bytes = Buffer.from(pdf.slice(data + 7, data + 7 + Number(dict.match(/\/Length\s+(\d+)/)[1])), "latin1");
    const cmap = (dict.includes("/FlateDecode") ? inflateSync(bytes) : bytes).toString("ascii");
    assert(cmap.includes("begincmap"));
    assert.doesNotMatch(cmap, /<[0-9a-f]+>\s+<0000>\s*$/im);
  }
}

export default async function printing(page, url) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const click = selector => page.locator(selector).click();
  const wait = predicate => page.waitForFunction(predicate, null);
  const menu = async action => {
    await click("#files");
    await click('[data-file="' + action + '"]');
  };
  async function download(trigger, pages) {
    const name = await page.locator("#name").inputValue();
    const ready = page.waitForEvent("download");
    await trigger();
    const file = await ready;
    assert.equal(file.suggestedFilename(), name + ".pdf");
    const pdf = (await readFile(await file.path())).toString("latin1");
    assert(pdf.startsWith("%PDF-") && pdf.trimEnd().endsWith("%%EOF"));
    const count = pdf.match(/\/Type\s*\/Page\b/g)?.length;
    assert(count > 0);
    if (pages) assert.equal(count, pages);
    return pdf;
  }

  await page.goto(url + "?app=text");
  await wait(() => document.querySelector(".sheet[data-raster='1-final'] canvas")?.width);
  await page.locator("#ime").focus();
  await page.keyboard.insertText("打印验证");
  await wait(() => document.getElementById("paper").dataset.generation === "2" &&
    document.getElementById("paper").dataset.phase === "complete");
  const count = +await page.locator("#paper").getAttribute("data-pages");
  const title = await page.title();
  assert(title.startsWith("• "));
  await download(() => menu("pdf"), count);
  assert.equal(await page.title(), title);
  assert.equal(await page.evaluate(() => document.activeElement.id), "ime");
  await menu("print");
  const previousPreview = await page.getAttribute("#print-host iframe", "src");
  await click("#print-close");
  await page.keyboard.press("Control+p");
  await wait(() => !document.getElementById("print-now").disabled);
  const frame = page.locator("#print-host iframe");
  assert((await frame.getAttribute("src")).startsWith("blob:"));
  assert.notEqual(await frame.getAttribute("src"), previousPreview);
  for (const [width, height] of [[393, 793], [844, 390], [1366, 900]]) {
    await page.setViewportSize({ width, height });
    for (const selector of ["#print-open", "#print-download", "#print-now", "#print-close", "#print-host iframe"]) {
      assert(await page.locator(selector).evaluate(node => {
        const r = node.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
          node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), selector + " obscured at " + width);
    }
  }
  await download(() => click("#print-download"), count);

  // Exercise the preview's command and fallback without sending a print job.
  await frame.evaluate(node => {
    Object.defineProperty(node, "contentWindow", { value: {
      print() {
        if (node.dataset.invoked) throw new Error("Printing unavailable");
        node.dataset.invoked = "true";
      }
    } });
  });
  await click("#print-now");
  assert.equal(await frame.getAttribute("data-invoked"), "true");
  await click("#print-now");
  assert(await page.locator("#print-now").isDisabled());
  assert(await page.locator("#print-open").isVisible());
  await click("#print-close");
  await wait(() => document.activeElement.id === "ime" && !document.querySelector("#print-host iframe"));
  assert.equal(await page.locator("#paper").getAttribute("data-generation"), "2");
  assert.equal(await page.title(), title);
  await page.keyboard.press("Control+z");
  await wait(() => !document.title.startsWith("• "));

  await switchDocument(page, "sheet");
  await click('[data-cell="C3"]');
  await page.locator("#cell-input").fill("13");
  await page.locator("#cell-input").press("Enter");
  await wait(() => document.title.startsWith("• "));
  await download(() => menu("pdf"));
  await menu("print");
  await page.locator("#print-host iframe").waitFor();
  await click("#print-close");
  assert((await page.title()).startsWith("• "));
  await click("#panel-undo");
  await wait(() => !document.title.startsWith("• "));

  await switchDocument(page, "slide");
  await click("#mode");
  const slides = await page.locator("[data-thumb]").count();
  assert(slides > 1);
  checkSlideText(await download(() => menu("pdf"), slides));
  await menu("print");
  await page.locator("#print-download").waitFor();
  checkSlideText(await download(() => click("#print-download"), slides));
  await click("#print-close");
  assert(!(await page.title()).startsWith("• "));
  assert.deepEqual(errors, []);
}
