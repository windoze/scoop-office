import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const list = depth => readFile(new URL(
  "../../native/tests/word/fixtures/list-depth-" + depth + ".odt", import.meta.url
));

// Exercise the shipping URL and then embed the same module in a host page.
// These tests use the public API and real keyboard events, including two
// live Wasm applications. No globals are required by mountOffice itself.
export async function canvasEditor(page, home, runtime) {
  const loaded = [];
  page.on("request", request => loaded.push(new URL(request.url()).pathname));
  // Hold the larger binary while fonts arrive. The visible progress must
  // reflect an incomplete transfer, including on a server without a length.
  const pattern = "**/office.web/app.wasm";
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  await page.route(pattern, async route => {
    await gate;
    await route.continue();
  }, { times:1 });
  try {
    await page.goto(home + "?app=sheet", { waitUntil:"domcontentloaded" });
    await page.waitForFunction(() => {
      const meter = document.querySelector("#loading progress");
      return meter?.value > 0 && meter.value < 1 && !meter.closest("output").hidden;
    }, null, { timeout:30000 });
    assert.match(await page.locator("#loading small").innerText(), /MiB.*%/);
  } finally {
    resume();
  }
  await page.waitForFunction(() => document.querySelector("output")?.hidden, null, {timeout:60000});
  assert.equal(await page.locator("canvas").count(), 1);
  for (const binary of ["app.wasm", "native.wasm"])
    assert.equal(loaded.filter(path => path.endsWith("/office.web/" + binary)).length, 1);
  assert(!loaded.some(path => /\/(engine|panels)\.web\//.test(path)));

  const url = home + "?embedding";
  await page.route(url, route => route.fulfill({
    contentType:"text/html",
    body:'<style>*{margin:0}canvas{display:block;width:100%;height:420px}</style>' +
         '<canvas tabindex="0"></canvas><canvas tabindex="0"></canvas>',
  }));
  await page.goto(url);
  await page.evaluate(async runtime => {
    const { mountOffice } = await import(runtime);
    const [a,b] = document.querySelectorAll("canvas");
    window.changes = [];
    window.transfers = [];
    [window.left, window.right] = await Promise.all([
      mountOffice(a, {
        onChange: state => changes.push(state),
        pick: name => name,
        save(name, data) { transfers.push({ name, size:data.length }); return transfers.length > 1; },
        print: data => { window.preview = data.slice(0,4); },
      }),
      mountOffice(b, { readOnly:true }),
    ]);
    left.newDocument("word");
    right.newDocument("sheet");
  }, runtime);
  assert.equal(await page.evaluate(() => right.state.readOnly), true);
  assert.equal(await page.evaluate(() => left.state.readOnly), false);
  await page.locator("canvas").first().click({position:{x:600,y:220}});
  await page.keyboard.type("A");
  await page.waitForFunction(() => left.state.dirty, null, {timeout:6000});
  assert.equal(await page.evaluate(() => right.state.unsaved), false);
  const undo = await page.evaluate(() => /Mac/.test(navigator.platform) ? "Meta+z" : "Control+z");
  await page.keyboard.press(undo);
  await page.waitForFunction(() => !left.state.dirty, null, {timeout:6000});
  await page.keyboard.type("B");
  await page.waitForFunction(() => left.state.dirty, null, {timeout:6000});
  assert(await page.evaluate(() => left.export().length > 100 && left.state.dirty));
  // Exercise the same synthetic ODTs as the native worker. A rejected
  // import must not replace a dirty tab or stop the shared UI callbacks.
  const good = await list(2);
  const deep = await list(10);
  for (const [data, reason] of [[good.subarray(0, -10), "损坏"], [deep, "不支持"]]) {
    const result = await page.evaluate(async bytes => {
      const { id, revision } = left.state;
      try {
        await left.open("bad.odt", new Uint8Array(bytes));
        return ["accepted"];
      } catch (error) {
        const { information, busy, prompt } = left.state;
        left.confirm(false);
        return [information, busy, prompt === error.message, id === left.state.id,
          revision === left.state.revision, left.state.dirty, left.export().length > 100, prompt];
      }
    }, Array.from(data));
    assert(result.pop().includes(reason));
    assert.deepEqual(result, [true, false, true, true, true, true, true]);
  }
  const opened = await page.evaluate(async bytes => {
    const state = await right.open("levels.odt", new Uint8Array(bytes));
    return [state.name, state.busy, state.readOnly, new TextDecoder().decode(right.export("pdf").subarray(0,4))];
  }, Array.from(good));
  assert.deepEqual(opened, ["levels.odt", false, true, "%PDF"]);
  for (const expected of [1,2]) {
    await page.evaluate(() => left.save());
    await page.waitForFunction(n => transfers.length === n && !left.state.busy, expected, {timeout:10000});
    assert.equal(await page.evaluate(() => left.state.dirty), expected === 1);
  }
  await page.evaluate(() => left.print());
  await page.waitForFunction(() => window.preview, null, {timeout:10000});
  assert.equal(await page.evaluate(() => new TextDecoder().decode(preview)), "%PDF");
  const embedded = await readFile(new URL("../../native/tests/word/fixtures/embedded.odt", import.meta.url));
  assert.equal(await page.evaluate(async bytes =>
    (await right.open("object.odt", new Uint8Array(bytes))).name, Array.from(embedded)), "object - 副本.odt");
  for (const [kind, ext] of [["word","docx"], ["sheet","xlsx"], ["slides","pptx"]]) {
    const verified = await page.evaluate(async ({kind,ext}) => {
      left.switchTo(kind);
      const bytes = left.export(ext);
      const pdf = left.export("pdf");
      const state = await right.open("document." + ext, bytes);
      return [state.kind, state.name, state.readOnly, state.dirty,
        new TextDecoder().decode(bytes.subarray(0,2)), new TextDecoder().decode(pdf.subarray(0,4))];
    }, {kind,ext});
    assert.deepEqual(verified, [kind, "document." + ext, true, false, "PK", "%PDF"]);
  }
  assert.equal(await page.evaluate(() => left.destroy()), 0);
  assert.equal(await page.evaluate(() => left.destroy()), 0);
  assert.equal(await page.evaluate(() => right.setReadOnly(false).readOnly), false);
  assert.equal(await page.evaluate(() => right.switchTo("word").name), "document.docx");
  assert.equal(await page.evaluate(() => right.destroy()), 0);
  assert(await page.evaluate(() => changes.some(state => state.dirty)));
  console.log("Verified Scoop UI canvas, two concurrent editors, undo, save, print and all three formats");
}
