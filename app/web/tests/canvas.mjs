import assert from "node:assert/strict";

// Exercise the shipping URL and then embed the same module in a host page.
// These tests use the public API and real keyboard events, including two
// live Wasm applications. No globals are required by mountOffice itself.
export async function canvasEditor(page, home, runtime) {
  const loaded = [];
  page.on("request", request => loaded.push(new URL(request.url()).pathname));
  await page.goto(home + "?app=sheet");
  await page.waitForFunction(() => document.querySelector("output")?.hidden, null, {timeout:60000});
  assert.equal(await page.locator("canvas").count(), 1);
  assert(loaded.some(path => path.endsWith("/office.web/app.wasm")));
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
  for (const expected of [1,2]) {
    await page.evaluate(() => left.save());
    await page.waitForFunction(n => transfers.length === n && !left.state.busy, expected, {timeout:10000});
    assert.equal(await page.evaluate(() => left.state.dirty), expected === 1);
  }
  await page.evaluate(() => left.print());
  await page.waitForFunction(() => window.preview, null, {timeout:10000});
  assert.equal(await page.evaluate(() => new TextDecoder().decode(preview)), "%PDF");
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
