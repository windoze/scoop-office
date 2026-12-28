import assert from "node:assert/strict";

export default async function presentation(page, url) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url + "?app=slide");
  await page.waitForSelector(".sl-frame .sl-object");
  const tab = (name) => page.locator(".sl-tabs").getByText(name, { exact: true }).click();
  const tool = (name) => page.locator(".sl-options").getByText(name, { exact: true }).click();
  const connection = await page.evaluateHandle(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    const { connectPresentation } = await import(entry);
    return connectPresentation(
      { actor: "author", instance: "job", kind: "agent", origin: "test" },
      { write: true }
    );
  });
  const state = () => connection.evaluate((port) => port.snapshot());
  const start = await state();
  const uid = start.document.slides[0].uid;
  await page.locator('[data-thumb="1"]').click();
  await tab("幻灯片");
  await tool("新建节");
  const name = page.getByLabel("节名称", { exact: true });
  await name.fill("第二节");
  await name.press("Enter");
  assert(await page.locator(".sl-section").filter({ hasText: "第二节" }).isVisible());
  assert.equal((await state()).document.slides[2].sectionName, "第二节");
  await tool("上移节");
  assert.equal((await state()).document.slides[2].uid, uid);
  const submit = async (n, base, edits) =>
    connection.evaluate((p, [a, b, c]) => p.submit(a, b, c), [n, base, edits]);
  const edit = [{ slide: uid, field: "notes", value: "服务端备注" }];
  const r = await submit(1, start.revision, edit);
  assert.equal(r.code, "Applied");
  assert.equal(r.changes[0].after, "服务端备注");
  assert((await submit(1, start.revision, edit)).replayed);
  assert.equal((await submit(2, start.revision, edit)).code, "Overlap");
  await page.click("#panel-undo");
  let first = (await state()).document.slides[0];
  assert.equal(first.uid, uid);
  assert.equal(first.notes, "服务端备注");
  await page.locator('[data-thumb="0"]').click();
  await tab("设计");
  await tool("夜幕");
  await tool("两栏内容");
  first = (await state()).document.slides[0];
  assert.equal(first.layout, "twoObj");
  assert.equal(first.background, "18213B");
  await tab("对象");
  await tool("圆角矩形");
  await page.getByRole("button", { name: "两端对齐", exact: true }).click();
  const rounded = (await state()).document.slides[0].shapes.at(-1);
  assert.equal(rounded.kind, "roundRect");
  assert.equal(rounded.align, "justify");
  await page.getByRole("button", { name: "删除所选对象", exact: true }).click();
  await tab("切换");
  await tool("切入");
  assert.equal((await state()).document.slides[0].transition.effect, "cut");
  await tool("溶解");
  assert.equal((await state()).document.slides[0].transition.effect, "dissolve");
  await tool("揭开");
  await page.getByLabel("方向", { exact: true }).selectOption("ru");
  const uncover = (await state()).document.slides[0].transition;
  assert.equal(uncover.effect, "pull");
  assert.equal(uncover.direction, "ru");
  await tool("覆盖");
  assert.equal((await state()).document.slides[0].transition.direction, "ru");
  await tool("推进");
  assert.equal((await state()).document.slides[0].transition.direction, "l");
  await tool("应用到全部");
  await tab("动画");
  await page.locator(".sl-frame .sl-object").filter({ hasText: "沿河而行" }).first().click();
  await tool("淡化");
  await tool("缩放");
  await page.getByLabel("开始方式").selectOption("after");
  await tool("退出");
  const doc = (await state()).document;
  first = doc.slides[0];
  assert.equal(first.animations.length, 2);
  assert.equal(first.animations[1].trigger, "after");
  assert(first.animations[1].exit);
  assert(doc.slides.every((s) => s.transition.effect === "push"));
  await tab("放映");
  await tool("从头开始");
  await page.waitForSelector(".sl-playing");
  await page.keyboard.press("b");
  assert(await page.locator(".sl-playing.sl-black").count());
  await page.keyboard.press("b");
  await page.keyboard.press("n");
  assert.equal(await page.locator(".sl-speaker").innerText(), "服务端备注");
  await page.keyboard.press("n");
  const title = page.locator(".sl-frame .sl-object").filter({ hasText: "沿河而行" }).first();
  assert.equal(await title.evaluate((node) => node.style.visibility), "hidden");
  await page.keyboard.press("ArrowRight");
  assert((await page.locator(".sl-position").innerText()).startsWith("1 /"));
  assert(await title.evaluate((node) => node.getAnimations().length >= 1));
  const playing = await state();
  const liveNote = [{ slide: first.uid, field: "notes", value: "演讲备注已更新" }];
  assert((await submit(2, playing.revision, liveNote)).applied);
  await page.keyboard.press("n");
  assert.equal(await page.locator(".sl-speaker").innerText(), "演讲备注已更新");
  await page.keyboard.press("n");
  assert(await title.evaluate((node) => node.getAnimations().length >= 1));
  await page.keyboard.press("Control+z");
  assert.equal((await state()).revision, playing.revision + 1);
  await page.keyboard.press("ArrowRight");
  assert((await page.locator(".sl-position").innerText()).startsWith("2 /"));
  await page.keyboard.press("Escape");
  await page.waitForSelector(".sl-playing", { state: "detached" });
  await tab("幻灯片");
  for (const i of [0, 2]) {
    await page.locator(`[data-thumb="${i}"]`).click();
    await tool("隐藏幻灯片");
  }
  await tab("放映");
  await tool("从头开始");
  await page.waitForSelector(".sl-playing");
  for (const key of ["End", "Home"]) {
    await page.keyboard.press(key);
    assert.equal(await page.locator(".sl-position").innerText(), "2 / 3");
  }
  await page.keyboard.press("Escape");
  await page.waitForSelector(".sl-playing", { state: "detached" });
  await page.click("#panel-undo");
  await page.click("#panel-undo");
  await page.locator('[data-thumb="0"]').click();
  const review = await page.evaluate(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    const { connectPresentation } = await import(entry);
    const writer = connectPresentation({ actor: "assistant", instance: "proposal" }, { suggest: true });
    const editor = connectPresentation(
      { actor: "reviewer", instance: "approval" },
      { write: true, review: true }
    );
    const { document: doc, revision } = writer.snapshot();
    const proposed = writer.suggest(1, revision, [
      { slide: doc.slides[0].uid, field: "notes", value: "审核后显示" },
    ]);
    const before = editor.snapshot().revision;
    const accepted = editor.accept(1, proposed.proposal.id);
    const events = editor.read(revision).events;
    const outcome = writer.suggestion(1);
    const abandoned = writer.suggest(2, accepted.revision, [
      { slide: doc.slides[0].uid, field: "notes", value: "撤回的任务" },
    ]);
    writer.close();
    const cancelled = editor.accept(2, abandoned.proposal.id);
    editor.close();
    return [
      outcome.state,
      cancelled.applied,
      proposed.code,
      before === revision,
      accepted.author.actor,
      events[0].source.actor,
      accepted.revision - revision,
    ];
  });
  assert.deepEqual(review, ["Accepted", false, "PendingReview", true, "assistant", "reviewer", 1]);
  await page.click("#panel-undo");
  assert.notEqual((await state()).document.slides[0].notes, "审核后显示");
  await page.click("#panel-redo");
  assert.equal((await state()).document.slides[0].notes, "审核后显示");
  await page.locator("#formats").selectOption("pptx");
  const downloaded = page.waitForEvent("download");
  await page.click("#download");
  await (await downloaded).saveAs("authoring.pptx");
  await page.waitForFunction(() => !document.querySelector("#download").disabled);
  await page.locator("#source").setInputFiles("authoring.pptx");
  await page.waitForFunction(() => document.querySelector("#name").value === "authoring");
  assert.equal((await submit(3, r.revision, edit)).code, "Disconnected");
  await tab("设计");
  assert.equal(
    await page.locator(".sl-options").getByText("夜幕", { exact: true }).getAttribute("aria-pressed"),
    "true"
  );
  await page.click("#mode");
  assert.equal(await page.locator(".sl-tabs button").count(), 1);
  await tab("放映");
  await tool("从头开始");
  await page.waitForSelector(".sl-playing");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".sl-playing", { state: "detached" });
  assert.deepEqual(errors, []);
  console.log("Presentation UI, timeline, sections, remote edits and PPTX round trip passed");
}
