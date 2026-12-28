import assert from "node:assert/strict";

async function dragScrollbar(page, target) {
  const track = await target.evaluate(node => {
    node.scrollTop = 0;
    const box = node.getBoundingClientRect();
    const width = node.offsetWidth - node.clientWidth - node.clientLeft;
    return { x:box.right-width/2, y:box.top+node.clientTop, height:node.clientHeight,
      width, overflow:node.scrollHeight-node.clientHeight,
      behavior:getComputedStyle(node).overscrollBehaviorY };
  });
  assert(track.width >= 8 && track.overflow > 0, JSON.stringify(track));
  assert.equal(track.behavior, "contain");
  await page.mouse.move(track.x, track.y + 8);
  await page.mouse.down();
  await page.mouse.move(track.x, track.y + track.height * .45, {steps:8});
  await page.mouse.up();
  assert(await target.evaluate(node => node.scrollTop > 0), "dragging a native thumb scrolls its view");
}

async function scrolling(page, snapshot) {
  const insert = page.locator('#panel-tools [aria-label="新建幻灯片"]');
  for (let n=0;n<10;n++) await insert.click();
  const list = page.locator(".sl-list");
  const selected = () => list.locator('[aria-current="true"]').getAttribute("data-thumb");
  assert.equal(await selected(), "10");
  const start = (await snapshot()).revision;
  await dragScrollbar(page, list);
  assert.equal(await selected(), "10");
  await page.locator(".sl-stage").focus();
  await page.keyboard.press("End");
  assert.equal(await selected(), "12");
  const visible = () => list.evaluate(node => {
    const active = node.querySelector('[aria-current="true"]').getBoundingClientRect();
    const frame = node.getBoundingClientRect();
    return active.top >= frame.top-1 && active.bottom <= frame.bottom+1 &&
      active.left >= frame.left-1 && active.right <= frame.right+1;
  });
  assert(await visible());
  await page.keyboard.press("Home");
  assert.equal(await selected(), "0");
  assert(await visible());
  assert.equal((await snapshot()).revision, start);
  const notes = page.locator(".sl-notes");
  await notes.fill("第一行\n" + "长备注\n".repeat(20));
  await notes.blur();
  const saved = await snapshot();
  await dragScrollbar(page, notes);
  assert.equal((await snapshot()).revision, saved.revision);
  assert.equal(await selected(), "0");
  await list.locator('[data-thumb="1"]').click();
  assert.equal(await notes.evaluate(node => node.scrollTop), 0);
  assert.equal(await selected(), "1");

  const desktop = page.viewportSize();
  await page.setViewportSize({width:480,height:840});
  const track = await list.evaluate(node => {
    node.scrollLeft = 0;
    const r = node.getBoundingClientRect();
    return {x:r.left+10, y:r.bottom-(node.offsetHeight-node.clientHeight)/2,
      width:r.width, overflow:getComputedStyle(node).overflowX};
  });
  assert.equal(track.overflow,"auto");
  await page.mouse.move(track.x,track.y);
  await page.mouse.down();
  await page.mouse.move(track.x+track.width*.42, track.y, {steps:8});
  await page.mouse.up();
  assert(await list.evaluate(node => node.scrollLeft > 0));
  assert.equal(await selected(),"1");
  await page.locator(".sl-stage").focus();
  await page.keyboard.press("End");
  assert.equal(await selected(),"12");
  assert(await visible());
  await page.setViewportSize(desktop);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert(await visible());
  console.log("Slide thumbnail and notes scrollbar drags, page reveal and edit history passed");
}

export async function slidesDrag(page, url) {
  const errors = [];
  const onError = error => errors.push(error.message);
  page.on("pageerror", onError);
  await page.goto(url + "?app=slide");
  await page.waitForSelector(".sl-frame .sl-object");
  const port = await page.evaluateHandle(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    const { connectPresentation } = await import(entry);
    return connectPresentation({ actor:"observer", instance:"slide-drag", origin:"test" }, {});
  });
  const snapshot = () => port.evaluate(connection => connection.snapshot());
  const summary = state => port.evaluate(async (connection, { revision, document: model }) => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    const { slideSummary } = await import(new URL("./slides.mjs", entry));
    return slideSummary(connection.around(revision, 0)[0], model);
  }, state);
  const thumb = index => page.locator('[data-thumb="' + index + '"]');
  const undo = () => page.click("#panel-undo");
  const before = await snapshot();
  const ids = state => state.document.slides.map(s => s.uid);
  const [a, b, c] = ids(before);
  const last = await thumb(2).boundingBox();
  await thumb(0).dragTo(thumb(2), { targetPosition:{x:last.width*.7, y:last.height*.8} });
  const moved = await snapshot();
  assert.deepEqual(ids(moved), [b, c, a]);
  assert.equal(await summary(moved), "调整幻灯片顺序 · 第 1 至 3 页");
  assert.equal(moved.revision, before.revision + 1);
  assert.equal(await thumb(2).getAttribute("aria-current"), "true");
  await undo();
  const undone = await snapshot();
  assert.deepEqual(ids(undone), [a, b, c]);
  assert.equal(await summary(undone), "撤销 · 调整幻灯片顺序 · 第 1 至 3 页");
  await page.click("#panel-redo");
  assert.deepEqual(ids(await snapshot()), [b, c, a]);
  await undo();
  await thumb(0).click();

  const drop = (kind, x, y) => page.evaluate(async ({kind, x, y}) => {
    const board = document.querySelector(".sl-frame .sl-canvas:not(.sl-template-preview)");
    const box = board.getBoundingClientRect();
    const dataTransfer = new DataTransfer();
    if (kind === "image") {
      const canvas = document.createElement("canvas");
      canvas.width = 42;
      canvas.height = 18;
      canvas.getContext("2d").fillRect(0, 0, 42, 18);
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      dataTransfer.items.add(new File([blob], "figure.png", {type:"image/png"}));
      dataTransfer.setData("text/plain", "figure.png");
    } else {
      dataTransfer.setData("text/plain", "拖入的文字\r\n第二行");
    }
    const init = {bubbles:true, cancelable:true, dataTransfer,
      clientX:box.left + box.width*x, clientY:box.top + box.height*y};
    for (const name of ["dragover", "drop"]) board.dispatchEvent(new DragEvent(name, init));
  }, {kind, x, y});

  const baseline = await snapshot();
  await drop("text", -.01, .3);
  assert.equal((await snapshot()).revision, baseline.revision);
  await drop("text", .3, .4);
  const withText = await snapshot();
  assert.equal(await summary(withText), "插入文本框 · 第 1 页");
  assert.equal(withText.revision, baseline.revision + 1);
  const added = withText.document.slides[0].shapes.at(-1);
  assert.equal(added.kind, "text");
  assert.equal(added.text, "拖入的文字\n第二行");
  assert(Math.abs(added.x + added.width/2 - before.document.width*.3) < 2);
  assert(Math.abs(added.y + added.height/2 - before.document.height*.4) < 2);
  await drop("image", .999, .999);
  await page.waitForFunction(() => document.querySelector(".sl-frame .sl-selected img")?.naturalWidth === 42);
  const withImage = await snapshot();
  assert.equal(await summary(withImage), "插入图片 · 第 1 页");
  const picture = withImage.document.slides[0].shapes.at(-1);
  assert.equal(withImage.revision, withText.revision + 1);
  assert.equal(picture.kind, "picture");
  assert.equal(picture.x + picture.width, before.document.width);
  assert.equal(picture.y + picture.height, before.document.height);
  await undo();
  assert.deepEqual((await snapshot()).document, withText.document);
  await undo();
  assert.deepEqual((await snapshot()).document, before.document);

  await page.click(".sl-play");
  await page.waitForSelector(".sl-playing");
  const presenting = await snapshot();
  await drop("text", .5, .5);
  assert.equal((await snapshot()).revision, presenting.revision);
  await page.keyboard.press("Escape");
  await page.waitForSelector(".sl-playing", {state:"detached"});
  await scrolling(page, snapshot);
  await thumb(0).click();
  await port.evaluate(connection => connection.close());
  await page.click("#mode");
  assert.equal(await thumb(0).getAttribute("draggable"), "false");
  await drop("text", .5, .5);
  assert.equal(await page.locator(".sl-frame .sl-object").count(), before.document.slides[0].shapes.length);
  page.off("pageerror", onError);
  assert.deepEqual(errors, []);
  console.log("Slide drag ordering, text, images, undo and read-only guards passed");
}

export default slidesDrag;
