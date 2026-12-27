import assert from "node:assert/strict";

// Exercise the public Wasm transport and archive, not a JavaScript model.
export async function checkCollaboration(run, base) {
  function action(text, value = "", note = "", cue = "") {
    return run("collaboration", text, [], JSON.stringify({
      value, note, cue, repo: "word-replay", time: "2026-12-26T14:00:00.000Z",
    }));
  }
  function view(...args) {
    const data = JSON.parse(action(...args).source);
    assert.equal(data.ok, true, data.message);
    return data;
  }
  const edit = (start, end, text) => {
    run("place", "", [start, 0, end, 0]);
    return run("type", text);
  };
  const show = id => view("show", id).preview;
  const save = () => run("save").source;
  const load = data => run("load", "", [], data);
  function open(text) {
    run("new");
    run("type", text);
    const file = JSON.parse(save());
    delete file.collaboration;
    load(JSON.stringify(file)); // Old Word Lite documents must still open.
    assert.equal(show("C0"), text);
  }

  open("魏延下令撤军。\n桥上还有人。");
  edit(6, 6, "立刻");
  assert.equal(action("source", "b").position[2], 0);
  edit(40, 43, "三百名车夫");
  assert.equal(action("source", "a").position[2], 12);
  edit(6, 12, "随即");
  view("source", "b");
  edit(18, 24, "过桥");
  view("source", "a");
  const live = edit(18, 24, "护送车夫过桥");
  const c1 = action("commit", "b", "桥上的人数");
  assert.equal(c1.generation, live.generation);
  assert.equal(c1.revision, live.revision);
  assert.notEqual(c1.collaborationVersion, live.collaborationVersion);
  assert.equal(show("C1"), "魏延下令过桥。\n桥上还有三百名车夫。");
  const combined = "魏延随即下令护送车夫过桥。\n桥上还有三百名车夫。";
  const data = save();
  assert.equal(JSON.parse(data).text, combined);
  load(data);
  const url = view("show", "C1").ref + "/p2#bytes=12,27";
  assert.equal(view("cue", url).preview, "三百名车夫");
  assert.equal(JSON.parse(action("commit", "a", "", url + "0").source).ok, false);
  assert.equal(view("state").head, "C1");
  const c2 = view("commit", "a", "护送车夫", url);
  assert.deepEqual(c2.commits.slice(0, 2).map(c => c.actor), ["a", "b"]);
  assert.equal(c2.commits[0].cues[0].ref, url);
  assert.equal(show("C2"), combined);
  assert.equal(view("all").head, "C2");

  open("桥上还有三百名车夫。");
  view("source", "b");
  view("offline");
  edit(12, 21, "四百名");
  edit(12, 21, "二百名");
  view("source", "a");
  edit(0, 0, "天亮时，");
  assert.equal(view("all").head, "C1");
  load(save());
  assert.equal(view("source", "b").offline, true);
  assert.equal(view("join").head, "C2");
  assert.equal(show("C2"), "天亮时，桥上还有二百名车夫。");
  assert.equal(view("all").head, "C2");

  open("三百名");
  view("offline");
  edit(0, 9, "二百名");
  view("source", "b");
  edit(0, 9, "五百名");
  view("all");
  view("source", "a");
  const conflict = JSON.parse(action("join").source);
  assert.equal(conflict.ok, false);
  assert.deepEqual([conflict.base, conflict.current, conflict.draft], ["三百名", "五百名", "二百名"]);
  assert.equal(view("resolve", "五百名中尚有二百名").head, "C2");
  assert.equal(show("C2"), "五百名中尚有二百名");
  const corrupt = JSON.parse(save());
  corrupt.collaboration.schema = -1;
  assert.throws(() => load(JSON.stringify(corrupt)));
  assert.equal(show("C2"), "五百名中尚有二百名");
  view("restore", "C1");
  assert.equal(view("state").head, "C2");
  assert.equal(JSON.parse(save()).text, "五百名");
  run("command", "撤销");
  assert.equal(JSON.parse(save()).text, "五百名中尚有二百名");

  // Review acceptance retains the writing source.
  open("建议");
  const { textConnections } = await import(new URL("text-sources.mjs", base));
  const ports = textConnections({
    call: (kind, text, args, data) => run(kind, text, args, data),
    blocked: () => false, apply: () => ports.committed(),
  });
  const ai = await ports.connect({ actor: "assistant-demo" }, { document: true, suggest: true, review: true });
  assert.equal((await ai.suggest(1, [{ ref: await ai.find("建议"), text: "正文" }])).code, "PendingReview");
  assert.equal((await ai.accept(1)).code, "Accepted");
  assert.equal(view("all").commits[0].name, "AI 助手");
  await ai.cancel();
  ports.revoke(true);

  // Exercise the same structured tool payloads the desktop editor receives,
  // including layout and immutable version reads after rich-object edits.
  run("new");
  const writer = (action, payload) => JSON.parse(run("collaboration", "writer_" + action, [],
    JSON.stringify({ ...payload, time:"2026-12-26T14:30:00.000Z" })).source);
  const start = writer("start", { input:"共同改稿" });
  assert.equal(start.ok, true);
  let serial = 0, version = 0;
  const call = (name, args = {}) => writer("call", { turn:start.turn, id:String(++serial), name, args });
  const batch = (...operations) => {
    const reply = call("doc_edit", { version, summary:"改稿", operations });
    assert.equal(reply.committed, true, reply.message);
    version = reply.version;
  };
  batch({ op:"append", text:"军情简报\n今晚到达。\n桥上还有二百名车夫。" },
    { op:"format", paragraph:1, command:"标题 1" },
    { op:"format", paragraph:2, size:16, font:"sans-serif" },
    { op:"command", paragraph:1, command:"页眉", text:"汉中" },
    { op:"command", paragraph:1, command:"页脚", text:"建兴十二年" });
  batch({ op:"table", text:"人物\t地点\n魏延\t桥头" }, { op:"format", paragraph:4, command:"表头" });
  batch({ op:"replace_text", paragraph:2, quote:"今晚", text:"明晨" },
    { op:"formula", paragraph:2, text:"x^2 + y^2" });
  batch({ op:"comment", paragraph:3, text:"已对照名册核实。" },
    { op:"command", paragraph:1, command:"书签" },
    { op:"command", paragraph:2, quote:"明晨", command:"链接", text:"https://example.com/" },
    { op:"command", paragraph:3, command:"脚注", text:"据随军军册。" });
  const current = call("doc_read", { view:"paragraphs" });
  const assignment = writer("call", { turn:start.turn, name:"doc_activity", id:"mark",
    args:{ action:"take", version, from:3 } });
  assert(assignment.assignment_changed);
  assert.match(view("state").division, /AI 助手 第3段/);
  assert.equal(call("doc_activity", { action:"return", version, from:3 }).ok, true);
  assert.equal(view("state").division, "");
  const notes = call("doc_read", { view:"notes" });
  assert.equal(current.notes, undefined);
  assert.equal(notes.paragraphs, undefined);
  assert.equal(start.messages[0].content, "共同改稿");
  assert.equal(call("doc_read", { view:"outline" }).paragraphs[0].text, "军情简报");
  assert.equal(call("doc_read", { find:"车夫" }).paragraphs[0].paragraph, 3);
  assert.deepEqual(notes.notes.map(note => note.kind), ["批注", "书签", "链接", "脚注"]);
  assert.equal(notes.header, "汉中");
  assert.equal(notes.footer, "建兴十二年");
  assert(current.paragraphs[3].table && current.paragraphs[4].table);
  assert.equal(JSON.parse(save()).objects.length, 1);
  const layout = call("doc_layout", { page:1 });
  assert(layout.pages >= 1 && layout.pieces.some(p => p.text.includes("军情简报")));
  const before = call("doc_history", { ref:"C2" });
  assert.equal(before.commit, "C2");
  assert.equal(before.author, "AI 助手");
  assert.deepEqual(before.references, []);
  batch({ op:"restore", text:"C2" });
  assert.equal(call("doc_edit", { version, reference:before.ref, summary:"核对",
    operations:[{ op:"comment", paragraph:1, text:"已核对版本" }] }).head, "C6");
  assert.deepEqual(call("doc_history", { ref:"C6" }).references, [before.ref]);
  assert.equal(writer("finish", { turn:start.turn, text:"改稿完成" }).ok, true);
  load(save());
  assert.equal(view("state").head, "C6");
  assert.equal(JSON.parse(save()).text, before.text);
  assert.equal(show("C2"), before.text);
  console.log("Verified AI paragraph styles, table, formula, notes, layout and version restore");
}

export async function checkCollaborationPanel(page, url) {
  const errors = [];
  const onError = e => errors.push(e.message);
  page.on("pageerror", onError);
  const click = id => page.locator("#" + id).click();
  const visible = id => page.locator("#" + id).waitFor();
  const switchTo = async actor => {
    await page.locator('#co-sources [data-source="' + actor + '"]').click();
    await page.locator('#co-sources [data-source="' + actor + '"][aria-pressed="true"]').waitFor();
  };
  const waitHead = id => page.locator('#co-history [data-commit="' + id + '"]').waitFor();
  const version = async id => {
    await page.locator('#co-history [data-commit="' + id + '"]').click();
    await visible("co-preview");
    return page.locator("#co-text").textContent();
  };
  const type = async (text, replace = false) => {
    const generation = await page.locator("#paper").getAttribute("data-generation");
    await page.locator("#ime").focus();
    if (replace) await page.keyboard.press("Control+a");
    await page.keyboard.insertText(text);
    await page.waitForFunction(g => document.querySelector("#paper").dataset.generation !== g, generation);
  };
  try {
    await page.goto(url);
    await page.locator("[data-new=text]").click();
    await page.waitForFunction(() => document.getElementById("name").value === "未命名文档" &&
      !document.querySelector("header").inert);
    await click("collab-open");
    await waitHead("C0");
    page.once("dialog", prompt => prompt.accept("执笔人"));
    await click("co-rename");
    await page.locator('#co-sources [data-source="a"]').getByText("执笔人").waitFor();
    await type("桥上还有三百名车夫。");
    await page.locator("#co-note").fill("初稿");
    await click("co-commit");
    await waitHead("C1");
    await click("co-log");
    assert.match(await page.locator("#co-history [data-commit=C1]").textContent(), /执笔人/);
    assert.equal(await version("C1"), "桥上还有三百名车夫。");
    await page.locator("#co-text").selectText();
    await page.waitForFunction(() => document.querySelector("#co-address").value.endsWith("#bytes=0,30"));
    await click("co-cite");
    const ref = await page.locator("#co-ref").inputValue();
    assert.match(ref, /^word:\/\/r[\w-]+\/C1#bytes=0,30$/);
    await switchTo("b");
    await page.locator(".peer-name").filter({hasText:"执笔人"}).waitFor();
    await page.locator(".peer-ink").first().waitFor();
    assert.equal(await page.locator("#co-ref").inputValue(), "");
    await type("桥上还有二百名车夫。", true);
    await click("co-all");
    await waitHead("C2");
    assert.equal(await version("C2"), "桥上还有二百名车夫。");
    await click("co-compare");
    assert.equal(await page.locator("#co-text del").textContent(), "三");
    assert.equal(await page.locator("#co-text ins").textContent(), "二");
    await click("co-preview-close");
    await switchTo("a");
    assert.equal(await page.locator("#co-ref").inputValue(), ref);
    await type("天亮时，桥上还有二百名车夫。", true);
    await click("co-commit");
    await waitHead("C3");
    const download = page.waitForEvent("download");
    await click("co-save");
    const archive = await download;
    assert.match(archive.suggestedFilename(), /\.wordlite$/);
    await page.waitForFunction(() => !document.querySelector("#download").disabled);
    await page.locator("#source").setInputFiles({
      name: "源稿.wordlite", mimeType: "application/json",
      buffer: await (await import("node:fs/promises")).readFile(await archive.path()),
    });
    await page.waitForFunction(() => document.getElementById("name").value === "源稿");
    assert.equal(await version("C3"), "天亮时，桥上还有二百名车夫。");
    await page.locator("#co-links button").click();
    await page.waitForFunction(() => document.querySelector("#co-preview-title").textContent === "引用预览");
    assert.equal(await page.locator("#co-text").textContent(), "桥上还有三百名车夫。");
    await click("co-preview-close");
    await click("co-offline");
    await visible("collab-pill");
    await type("两百人", true);
    await switchTo("b");
    await type("三百人", true);
    await click("co-commit");
    await waitHead("C4");
    await switchTo("a");
    await click("co-join");
    await visible("co-resolution");
    assert.equal(await page.locator("#co-draft").inputValue(), "两百人");
    assert.equal(await page.locator("#co-current").inputValue(), "三百人");
    await page.locator("#co-merged").fill("三百人已有两百人过桥");
    await click("co-later");
    await click("co-join");
    await visible("co-resolution");
    assert.equal(await page.locator("#co-merged").inputValue(), "三百人已有两百人过桥");
    await click("co-resolve");
    await waitHead("C5");
    assert.equal(await version("C5"), "三百人已有两百人过桥");
    await click("co-preview-close");
    const shortcut = page.waitForEvent("download");
    await page.locator("#ime").focus();
    await page.keyboard.press("Control+s");
    assert.equal((await shortcut).suggestedFilename(), "源稿.wordlite");
    await page.waitForFunction(() => !document.querySelector("#download").disabled);
    await click("mode");
    assert.equal(await page.isVisible("#co-commit"), false);
    await version("C1");
    assert.equal(await page.isDisabled("#co-restore"), true);
    await click("co-preview-close");
    await click("mode");
    await click("ai-open");
    assert.equal(await page.isVisible("#collaboration"), false);
    await click("collab-open");
    assert.equal(await page.isVisible("#assistant"), false);
    await page.waitForFunction(() => document.querySelector("#paper").dataset.phase === "complete");
    await page.evaluate(() => { window.onbeforeunload = null; });
    await checkCoauthor(page, url);
    assert.deepEqual(errors, []);
    console.log("Verified collaboration views, history, fixed references, reopen and offline resolution");
  } finally {
    page.off("pageerror", onError);
    await page.evaluate(() => { window.onbeforeunload = null; });
  }
}

// A contributor starts from a blank document. The model below chooses to defer
// an edit based on the handoff reported by the document activity tool.
async function checkCoauthor(page, url) {
  const field = id => page.locator("#" + id);
  const click = id => field(id).click();
  const endpoint = new URL("/v1", url).href, api = endpoint + "/chat/completions";
  const results = [];
  await page.route(api, route => {
    const last = route.request().postDataJSON().messages.at(-1);
    function reply(delta, finish_reason) {
      const event = { id:"coauthor", choices:[{ index:0, finish_reason, delta }] };
      return route.fulfill({ contentType:"text/event-stream",
        body:"data: " + JSON.stringify(event) + "\n\ndata: [DONE]\n\n" });
    }
    function invoke(id, name, args) {
      const tool = { id, type:"function", function:{ name, arguments:JSON.stringify(args) } };
      return reply({ tool_calls:[{ index:0, ...tool }] }, "tool_calls");
    }
    if (last.role === "user") {
      assert.equal(last.content, "改稿");
      return invoke("read", "doc_read", {});
    }
    const snapshot = JSON.parse(last.content);
    if (last.tool_call_id === "change") {
      results.push(snapshot);
      return reply({ content:"已核对。" }, "stop");
    }
    if (snapshot.activity.contributors.some(a => a.responsible_for.length > 0)) {
      results.push({ message:"已接手" });
      return reply({ content:"已保留接手段落。" }, "stop");
    }
    const operations = !results.length ? [
      { op:"append", text:"风起五丈原\n桥上还有二百人。" },
      { op:"format", paragraph:1, command:"标题 1" },
    ] : [{ op:"replace", paragraph:2, text:"战鼓响了。" }];
    const args = { version:snapshot.version, summary:"改稿", operations };
    return invoke("change", "doc_edit", args);
  });
  const request = async () => {
    await field("ai-input").fill("改稿");
    await click("ai-send");
    await field("ai-stop").waitFor({ state:"hidden" });
  };
  try {
    await page.goto(url);
    await page.locator("[data-new=text]").click();
    await page.waitForFunction(() => document.getElementById("name").value === "未命名文档" &&
      !document.querySelector("header").inert);
    await click("collab-open");
    await click("co-invite");
    await click("ai-settings");
    await field("ai-endpoint").fill(endpoint);
    await field("ai-model").fill("coauthor-replay");
    await page.locator('#ai-protocol input[value="openai-chat"]').check();
    await click("ai-apply");
    await request();
    assert.equal(results[0]?.head, "C1");
    await click("search");
    await field("query").fill("二百人");
    await click("next");
    await field("selected-count").waitFor();
    await click("dismiss");
    await click("ai-hold");
    await field("ai-taken").waitFor();
    await request();
    assert.match(results[1]?.message, /接手/);
    await click("ai-return");
    await field("ai-taken").waitFor({ state:"hidden" });
    await request();
    assert.equal(results[2]?.head, "C2");
    await page.locator(".ai-receipt button").last().click();
    await field("co-preview").waitFor();
    assert.match(await field("co-preview-title").innerText(), /C2.*AI 助手/);
    assert.equal(await field("co-text").textContent(), "风起五丈原\n战鼓响了。");
    await click("co-compare");
    assert.match(await page.locator("#co-text del").textContent(), /二百人/);
    await click("co-preview-close");
    console.log("Verified direct AI contribution, takeover, hand-back, revision receipt and comparison");
  } finally { await page.unroute(api); }
}
