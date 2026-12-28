import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function wordDrag(page, url) {
  const errors = [];
  const onError = error => errors.push(error.message);
  page.on("pageerror", onError);
  try {
    await page.goto(url);
    await page.click('[data-new="text"]');
    await page.waitForFunction(() => document.querySelector("#name").value === "未命名文档");
    const generation = () => page.locator("#paper").getAttribute("data-generation");
    const ready = previous => page.waitForFunction(previous => {
      const root = document.querySelector("#paper"), generation = root.dataset.generation;
      return generation !== previous && root.firstElementChild?.dataset.raster === generation + "-final";
    }, previous);
    const edit = async action => {
      const previous = await generation();
      await action();
      await ready(previous);
    };
    await ready();
    const port = await page.evaluateHandle(async () => {
      const { connectText } = await import(document.querySelector('script[src$="/editor.mjs"]').src);
      return connectText({ actor:"drag-observer" }, { document:true });
    });
    const read = () => port.evaluate(async connection => (await connection.read()).text);
    const caret = await page.locator("#paper .caret").boundingBox();
    const start = { x:caret.x - 12, y:caret.y + caret.height / 2 };
    const end = { x:caret.x + 190, y:start.y };
    const drop = (at, text, file) => page.evaluate(async ({ at, text, file }) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", text);
      if (file === "image") {
        const canvas = document.createElement("canvas");
        canvas.width = 52;
        canvas.height = 30;
        canvas.getContext("2d").fillRect(0, 0, 52, 30);
        const png = await new Promise(resolve => canvas.toBlob(resolve));
        dataTransfer.items.add(new File([png], "图片.PNG", { type:"image/png" }));
      } else if (file) {
        dataTransfer.items.add(new File([Uint8Array.from(file)], "拖入.docx"));
      }
      const target = document.elementFromPoint(at.x, at.y);
      const options = { bubbles:true, cancelable:true, dataTransfer, clientX:at.x, clientY:at.y };
      for (const name of ["dragover", "drop"]) target.dispatchEvent(new DragEvent(name, options));
    }, { at, text, file });
    await edit(() => drop(end, "甲乙丙丁"));
    assert.equal(await read(), "甲乙丙丁");
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("Shift+ArrowRight");
    await page.keyboard.press("Shift+ArrowRight");
    await page.waitForFunction(() => document.querySelector("#selected-count").textContent.includes("已选 2 "));
    const copyKey = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform) ? "Alt" : "Control");
    async function drag(destination, action) {
      const box = await page.locator("#paper .selection").first().boundingBox();
      if (action === "copy") await page.keyboard.down(copyKey);
      try {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(destination.x, destination.y, { steps:5 });
        await page.locator(".drop-caret").waitFor();
        if (action === "cancel") await page.keyboard.press("Escape");
      } finally {
        await page.mouse.up();
        if (action === "copy") await page.keyboard.up(copyKey);
      }
      await page.locator(".drop-caret").waitFor({ state:"detached" });
    }
    await drag(end, "cancel");
    assert.equal(await read(), "甲乙丙丁");
    await edit(() => drag(end, "move"));
    assert.equal(await read(), "丙丁甲乙");
    await edit(() => drag(start, "copy"));
    assert.equal(await read(), "甲乙丙丁甲乙");
    const undo = () => edit(() => page.click("#panel-undo"));
    await undo();
    assert.equal(await read(), "丙丁甲乙");
    await undo();
    assert.equal(await read(), "甲乙丙丁");
    await edit(() => drop(end, "外部\r\n文本"));
    assert.equal(await read(), "甲乙丙丁外部\n文本");
    await undo();
    await edit(() => drop(end, "图片.PNG", "image"));
    assert.equal(await read(), "甲乙丙丁");
    await undo();
    await port.evaluate(connection => connection.cancel());
    const stable = await generation();
    await page.click("#mode");
    await drop(start, "只读");
    await page.click("#mode");
    assert.equal(await generation(), stable);

    const docx = [...await readFile(new URL(
      "../../../vendor/scoop-text/examples/word-lite/regression/fixtures/Word-Lite/WordLite.docx",
      import.meta.url))];
    const replace = async accept => {
      const dialog = page.waitForEvent("dialog").then(async d => {
        const message = d.message();
        if (accept) await d.accept();
        else await d.dismiss();
        assert.match(message, /尚未保存/);
      });
      await Promise.all([dialog, drop(start, "拖入.docx", docx)]);
    };
    await replace(false);
    assert.equal(await generation(), stable);
    await page.click("#go-home");
    await replace(true);
    await page.waitForFunction(() => document.querySelector("#home").hidden &&
      document.querySelector("#name").value === "拖入");
    await ready(stable);
    assert.deepEqual(errors, []);
  } finally {
    page.off("pageerror", onError);
  }
}

export default wordDrag;
