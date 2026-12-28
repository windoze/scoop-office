import assert from "node:assert/strict";

export default async function sheetDrag(page, url) {
  const entry = new URL(url);
  entry.searchParams.set("app", "sheet");
  const errors = [];
  const onError = (error) => errors.push(error.message);
  page.on("pageerror", onError);
  try {
    await page.goto(entry.href);
    const cell = (id) => page.locator('[data-cell="' + id + '"]');
    await cell("A10").waitFor({ state: "visible" });
    const waitCell = (id, value) => page.waitForFunction(
      ([name, text]) => document.querySelector('[data-cell="' + name + '"]')?.textContent === text,
      [id, value]
    );
    const selection = (region) =>
      page.waitForFunction((address) => document.querySelector("#address").value === address, region);
    const undo = () => page.locator("#panel-undo").click();
    const drop = (id, text, mime = "image/png") => page.evaluate(async ([name, input, mime]) => {
      const dataTransfer = new DataTransfer();
      if (input !== null) dataTransfer.setData("text/plain", input);
      else {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 24;
        canvas.getContext("2d").fillRect(0, 0, 48, 24);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime));
        dataTransfer.items.add(new File([blob], "测试图片." + mime.slice(6), { type: mime }));
      }
      const target = document.querySelector('[data-cell="' + name + '"]');
      const { x, y } = target.getBoundingClientRect();
      const options = { bubbles: true, cancelable: true, clientX: x + 18, clientY: y + 12, dataTransfer };
      for (const name of ["dragover", "drop"]) target.dispatchEvent(new DragEvent(name, options));
    }, [id, text, mime]);
    const copyKey = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform) ? "Alt" : "Control");
    const drag = async (from, to, mode, image = false) => {
      const [a, b] = await page.evaluate(
        (names) => names.map((id) => document.querySelector('[data-cell="' + id + '"]').getBoundingClientRect().toJSON()),
        [from, to]
      );
      if (mode === "copy") await page.keyboard.down(copyKey);
      try {
        await page.mouse.move(a.x + 18, a.y + (image ? 8 : 1));
        await page.mouse.down();
        await page.mouse.move(b.x + 18, b.y + 8, { steps: 5 });
        if (!image)
          await page.waitForFunction((label) => document.querySelector("#sheet-info").textContent.startsWith(label),
            mode === "copy" ? "复制到" : "移动到");
        if (mode === "cancel") await page.keyboard.press("Escape");
      } finally {
        await page.mouse.up();
        if (mode === "copy") await page.keyboard.up(copyKey);
      }
    };

    await drop("A10", "7\t=A10*3\r\n001\t75%\r\n");
    await selection("A10:B11");
    await waitCell("B10", "21");
    await waitCell("A11", "001");
    await drop("A10", "7\t=A10*3\r\n001\t75%\r\n");
    await drag("A10", "C10", "cancel");
    await selection("A10:B11");
    await drag("A10", "C10", "move");
    await selection("C10:D11");
    await waitCell("A10", "");
    await waitCell("D10", "21");
    await drag("C10", "E10", "copy");
    await selection("E10:F11");
    await waitCell("C10", "7");
    await waitCell("F10", "21");
    await cell("F10").click();
    assert.equal(await page.locator("#cell-input").inputValue(), "=E10*3");
    await undo();
    await selection("C10:D11");
    await waitCell("E10", "");
    await undo();
    await selection("A10:B11");
    await waitCell("A10", "7");
    await undo();
    await waitCell("A10", "");

    await drop("C10", null);
    const image = page.locator(".sheet-art.selected img");
    await image.waitFor({ state: "visible" });
    await selection("C10");
    assert.match(await image.getAttribute("src"), /^data:image\/png;base64,/);
    await drag("C10", "D10", "copy", true);
    await selection("D10");
    await page.waitForFunction(() => document.querySelectorAll(".sheet-art img").length === 2);
    await undo();
    await selection("C10");
    await page.waitForFunction(() => document.querySelectorAll(".sheet-art img").length === 1);
    await drag("C10", "D10", "move", true);
    await selection("D10");
    await undo();
    await selection("C10");
    await undo();
    await image.waitFor({ state: "detached" });
    await drop("C10", null, "image/webp");
    await image.waitFor({ state: "visible" });
    assert.match(await image.getAttribute("src"), /^data:image\/png;base64,/);
    await undo();
    await image.waitFor({ state: "detached" });
    await page.locator("#mode").click();
    await page.waitForFunction(() => document.querySelector("#cell-input").readOnly);
    await waitCell("C10", "");
    await drop("C10", "只读");
    await waitCell("C10", "");
    await page.locator("#mode").click();
    await page.waitForFunction(() => !document.querySelector("#cell-input").readOnly);
    await cell("A10").waitFor({ state: "visible" });

    // Match the native history test. A direct edit invalidates the earlier
    // write to A10, but a newer change in B10 can still be undone and redone.
    await drop("A10", "first");
    await waitCell("A10", "first");
    await drop("B10", "25%");
    await waitCell("B10", "25%");
    const connection = await page.evaluateHandle(async () => {
      const { connectWorkbook } = await import(document.querySelector('script[src$="/editor.mjs"]').src);
      const scope = { sheet: 1, range: [9, 0, 10, 1] };
      const port = connectWorkbook({ actor: "agent" }, { scope: [scope], write: true });
      return { port, scope };
    });
    const write = (n, value) => connection.evaluate(async ({ port, scope }, { n, value }) => {
      const { revision } = port.read(scope);
      return (await port.submit(n, revision, [{ sheet: 1, row: 9, column: 0, kind: "text", value }])).code;
    }, { n, value });
    try {
      assert.equal(await write(1, "foreign"), "Applied");
      await waitCell("A10", "foreign");
      await undo();
      await waitCell("B10", "");
      await waitCell("A10", "foreign");
      assert(await page.locator("#panel-undo").isDisabled());
      assert.equal(await write(2, "again"), "Applied");
      await page.locator("#panel-redo").click();
      await waitCell("A10", "again");
      await waitCell("B10", "25%");
      // B10 introduced a percentage style. It cannot be undone once a
      // different source depends on that same style.
      assert.equal(await connection.evaluate(async ({ port, scope }) => {
        const { revision, cells } = port.read(scope);
        const { style } = cells.find(c => c.row === 9 && c.column === 1);
        return (await port.submit(3, revision, [
          { sheet: 1, row: 10, column: 0, kind: "number", value: "0.75", style }
        ])).code;
      }), "Applied");
      await waitCell("A11", "75%");
      assert(await page.locator("#panel-undo").isDisabled());
    } finally {
      await connection.evaluate(({ port }) => port.cancel());
      await connection.dispose();
    }
    assert.deepEqual(errors, []);
  } finally {
    page.off("pageerror", onError);
  }
}

export { sheetDrag };
