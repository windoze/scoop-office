import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Exercise the actual editing canvas, including the time before typing stops.
// No tight wall-clock budget here: CI hosts vary in CPU and frame rate.
export default async function typing(page) {
  const untilFinal = () => page.waitForFunction(() => {
    const paper = document.querySelector("#paper");
    return paper.firstElementChild?.dataset.raster === paper.dataset.generation + "-final";
  });
  await untilFinal();
  await page.locator("#ime").focus();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("一");
  await page.waitForFunction(() => document.querySelector("#paper").dataset.generation === "2");
  await untilFinal();

  // Use Chrome's real composition path. One composition is one undo step.
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.imeSetComposition", {text:"zhong",selectionStart:5,selectionEnd:5});
    await cdp.send("Input.insertText", {text:"中文"});
  } finally { await cdp.detach(); }
  const length = n => page.waitForFunction(n =>
    Number(document.querySelector("#chars").textContent.replace(/\D/g, "")) === n, n);
  await length(3);
  await untilFinal();
  await page.keyboard.press("Control+z");
  await length(1);
  await page.keyboard.press("Control+y");
  await length(3);
  await untilFinal();

  await page.evaluate(() => {
    const root = document.querySelector("#paper");
    const target = root.firstElementChild;
    const samples = window.typingSamples = {inputs:0, shown:0, strips:0, frames:[]};
    let last;
    document.querySelector("#ime").addEventListener("input", () => {
      samples.inputs++;
      last = performance.now();
    });
    new MutationObserver(() => {
      if (!last || !target.dataset.raster?.startsWith(root.dataset.generation + "-")) return;
      if (target.dataset.raster.endsWith("-ink")) samples.strips++;
      samples.frames.push(Math.round(performance.now() - last));
      samples.shown = samples.inputs;
      last = null;
    }).observe(target, {attributes:true, attributeFilter:["data-raster"]});
  });
  await page.keyboard.type("abcdefghij", {delay:65});
  await length(13);
  await untilFinal();
  const samples = await page.evaluate(() => window.typingSamples);
  assert.equal(samples.inputs, 10);
  assert.equal(samples.shown, 10);
  assert(samples.strips > 0, "No local paragraph repaint was presented while typing");
  assert(samples.frames.length > 1, "No visible updates until typing stopped");

  // Verify that the screen agrees with an independently rendered PNG,
  // including glyphs, punctuation, paper and dynamic fields.
  const saved = page.waitForEvent("download");
  await page.click("#files");
  await page.click('[data-file="png"]');
  const png = await readFile(await (await saved).path());
  const equal = await page.evaluate(async source => {
    const data = Uint8Array.from(atob(source), c => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([data], {type:"image/png"}));
    const page = document.querySelector("#paper .sheet canvas");
    const {width, height} = page;
    if (width !== image.width || height !== image.height) return false;
    const ctx = new OffscreenCanvas(width, height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    image.close();
    const pixels = context => new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
    const a = pixels(page.getContext("2d")), b = pixels(ctx);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }, png.toString("base64"));
  assert(equal, "Editing canvas differs from PNG export");
  // Changing the selection or an unrelated form field must not consume
  // the document history.
  const filename = await page.locator("#name").inputValue();
  await page.locator("#name").focus();
  await page.keyboard.press("End");
  await page.keyboard.type("a");
  assert.equal(await page.locator("#name").inputValue(), filename + "a");
  await page.keyboard.press("ControlOrMeta+z");
  await length(13);
  assert.equal(await page.locator("#name").inputValue(), filename);
  await page.locator("#ime").focus();
  await page.keyboard.press("Control+z");
  await length(12);
  await page.keyboard.insertText("新");
  await length(13);
  assert(await page.locator("#panel-redo").isDisabled());
  // A heading changes both the paragraph and the active font. Real Enter must reset both.
  const fontSize = await page.locator("#字号").inputValue();
  const bold = page.locator('#ribbon [data-command="加粗"]');
  await page.locator("#样式").selectOption("标题 1");
  await page.waitForFunction(size => +document.getElementById("字号").value > +size, fontSize);
  assert.equal(await bold.getAttribute("aria-pressed"), "true");
  await page.locator("#ime").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(size => document.getElementById("字号").value === size, fontSize);
  assert.equal(await bold.getAttribute("aria-pressed"), "false");
  await page.keyboard.insertText("正文");
  await length(16);
  assert.equal(await page.locator("#字号").inputValue(), fontSize);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await length(13);
  await page.waitForFunction(size => +document.getElementById("字号").value > +size, fontSize);
  await page.keyboard.press("Control+z");
  await page.waitForFunction(size => document.getElementById("字号").value === size, fontSize);
  console.log("Verified heading Enter, IME, history, canvas and PNG. Typing times (ms)", samples.frames);
}
