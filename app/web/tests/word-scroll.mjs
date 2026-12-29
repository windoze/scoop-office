import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

export async function wordScroll(page, url) {
  // Hold only the full pager's deliveries after a real provisional extent.
  // The viewport worker still receives and renders the user's drag request.
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(source, options) {
        super(source, options);
        if (options?.name !== "word-pagination") return;
        const pending = [];
        this.addEventListener("message", event => {
          if (!window.holdWordPages || !(event.data.progress || event.data.value?.complete)) return;
          if (!window.wordPrefix) {
            if (event.data.progress?.estimate >= 150) window.wordPrefix = event.data.progress;
            return;
          }
          event.stopImmediatePropagation();
          pending.push(event.data);
        });
        window.releaseWordPages = () => {
          window.holdWordPages = false;
          for (const data of pending) this.dispatchEvent(new MessageEvent("message", { data }));
        };
      }
    };
  });
  await page.setViewportSize({ width:1200, height:510 });
  await page.goto(url + "?app=text");
  await page.locator("#paper .sheet canvas").first().waitFor();
  const viewport = page.locator("#viewport");
  const selected = page.locator("#selected-count");
  const thumbs = page.locator("#thumbs");
  const redraw = () => page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const top = node => node.evaluate(element => element.scrollTop);
  const jump = async n => {
    await page.fill("#page", String(n));
    await page.press("#page", "Enter");
    await redraw();
    assert.equal(await page.inputValue("#page"), String(n));
  };
  const drag = async (node, down, fraction = 1) => {
    const bar = await node.evaluate(el => {
      const box = el.getBoundingClientRect();
      const height = el.clientHeight, range = el.scrollHeight - height;
      const thumb = Math.max(16, height * height / el.scrollHeight);
      const offset = range ? (height - thumb) * el.scrollTop / range : 0;
      return {
        range, gutter:el.offsetWidth - el.clientWidth,
        x:box.left + el.clientLeft + (el.clientWidth + el.offsetWidth) / 2,
        y:box.top + el.clientTop + offset + thumb / 2,
        first:box.top + el.clientTop + 2, last:box.top + el.clientTop + height - 2
      };
    });
    assert(bar.range > 0 && bar.gutter > 0, "Expected a visible native scrollbar");
    await page.mouse.move(bar.x, bar.y);
    await page.mouse.down();
    const end = down ? bar.first + (bar.last - bar.first) * fraction : bar.first;
    await page.mouse.move(bar.x, end, {steps:12});
    await page.mouse.up();
    await redraw();
    const current = await top(node);
    assert(down ? Math.abs(current / bar.range - fraction) < .1 : current < bar.range * .1,
      "Dragging the scroll thumb should reach the requested edge, got " + current + " / " + bar.range);
  };
  for (const node of [viewport, thumbs, page.locator("#headings")]) {
    assert.deepEqual(await node.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.scrollbarGutter, style.overscrollBehaviorY];
    }), ["stable", "contain"]);
  }
  await page.locator("#ime").press("Control+Home");
  await page.locator("#ime").press("Shift+ArrowRight");
  await selected.waitFor();
  const selection = await selected.textContent();
  await drag(thumbs, true);
  assert.equal(await top(viewport), 0);
  await drag(viewport, true);
  const count = await page.locator("#count").textContent();
  assert(Number(count) > 1);
  assert.equal(await page.inputValue("#page"), count);
  assert.equal(await selected.textContent(), selection);
  await jump(1);
  const box = await viewport.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => document.getElementById("viewport").scrollTop > 0);
  assert.equal(await selected.textContent(), selection);
  await page.click("#larger");
  await redraw();
  assert((await top(viewport)) > 0);
  await page.click("#mode");
  assert.equal(await page.getAttribute("#mode", "aria-pressed"), "true");
  await jump(Number(count));
  await drag(viewport, false);
  assert.equal(await page.inputValue("#page"), "1");
  await drag(viewport, true);
  assert.equal(await page.inputValue("#page"), count);
  await page.click("#mode");
  await jump(1);
  assert.equal(await top(viewport), 0);
  await page.evaluate(() => { window.holdWordPages = true; });
  const table = gunzipSync(await readFile(new URL("./fixtures/table.wordlite.gz", import.meta.url)));
  await page.setInputFiles("#source", { name:"table.wordlite", mimeType:"application/octet-stream", buffer:table });
  await page.waitForFunction(() => +document.getElementById("paper").dataset.pages >= 150);
  const prefix = await page.evaluate(() => window.wordPrefix);
  assert(prefix && prefix.count < 100);
  await drag(viewport, true, Math.min(.75, 200 / prefix.estimate));
  const distant = Number(await page.inputValue("#page"));
  assert(distant >= 100 && distant > prefix.count);
  await page.waitForFunction(index => document.querySelector('[data-page="' + index + '"]')?.dataset.raster, distant - 1);
  assert.equal(await page.getAttribute("#paper", "data-phase"), "paginating");
  await page.evaluate(() => window.releaseWordPages());
  await page.waitForFunction(() => document.getElementById("paper").dataset.phase === "complete");
  await redraw();
  assert.equal(Number(await page.inputValue("#page")), distant);
  await page.waitForFunction(index => {
    const paper = document.getElementById("paper");
    return paper.children[index]?.dataset.raster === paper.dataset.generation + "-final";
  }, distant - 1);
  console.log("Verified native Word scroll thumb drags, thumbnail isolation, wheel, zoom, selection, reading and remote page", distant);
}
