import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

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

  const { textConnections } = await import(new URL("text-sources.mjs", base));
  const ports = textConnections({
    call: (kind, text, args, data) => run(kind, text, args, data),
    blocked: () => false, apply: () => ports.committed(),
  });
  open("魏延下令撤军。\n桥上还有人。");
  const initial = view("state");
  assert.equal(initial.active, "local");
  assert.equal(initial.name, "我");
  assert.deepEqual(initial.authors.map(a => a.id), ["local"]);
  assert(!("offline" in initial));
  for (const actionName of ["source", "offline", "join", "discard", "resolve"]) {
    assert.equal(JSON.parse(action(actionName, "b").source).ok, false);
  }
  const ai = await ports.connect({ actor: "assistant-demo" }, { document:true, write:true });
  edit(6, 6, "立刻");
  assert.equal((await ai.submit(1, [{ ref:await ai.find("人"), text:"三百名车夫" }])).code, "Applied");
  assert.equal(run("state").position[2], 12);
  edit(6, 12, "随即");
  assert.equal((await ai.submit(2, [{ ref:await ai.find("撤军"), text:"过桥" }])).code, "Applied");
  await ai.cancel();
  ports.revoke(true);
  const live = edit(18, 24, "护送车夫过桥");
  const c1 = action("commit", "ai", "桥上的人数");
  assert.equal(c1.generation, live.generation);
  assert.equal(c1.revision, live.revision);
  assert.notEqual(c1.collaborationVersion, live.collaborationVersion);
  assert.equal(show("C1"), "魏延下令过桥。\n桥上还有三百名车夫。");
  const combined = "魏延随即下令护送车夫过桥。\n桥上还有三百名车夫。";
  const data = save();
  assert.equal(JSON.parse(data).text, combined);
  load(data);
  assert.deepEqual(view("state").authors.map(a => [a.id, a.name]), [["local", "我"], ["ai", "AI 助手"]]);
  const url = view("show", "C1").ref + "/p2#bytes=12,27";
  assert.equal(view("cue", url).preview, "三百名车夫");
  assert.equal(JSON.parse(action("commit", "", "", url + "0").source).ok, false);
  assert.equal(view("state").head, "C1");
  const c2 = view("commit", "", "护送车夫", url);
  assert.deepEqual(c2.commits.slice(0, 2).map(c => c.actor), ["local", "ai"]);
  assert.equal(c2.commits[0].cues[0].ref, url);
  assert.equal(show("C2"), combined);
  assert.equal(view("all").head, "C2");

  const corrupt = JSON.parse(save());
  corrupt.collaboration.schema = -1;
  assert.throws(() => load(JSON.stringify(corrupt)));
  assert.equal(show("C2"), combined);
  view("restore", "C1");
  assert.equal(view("state").head, "C2");
  assert.equal(JSON.parse(save()).text, show("C1"));
  run("command", "撤销");
  assert.equal(JSON.parse(save()).text, combined);

  // A v1 draft remains recoverable after upgrading the archive. It never
  // replaces the working document or becomes a citable version on load.
  open("三百名");
  const legacy = JSON.parse(save());
  const { collaboration: meta, ...original } = legacy;
  edit(0, 9, "二百名");
  const { collaboration: changes, ...draft } = JSON.parse(save());
  meta.schema = 1;
  meta.active = "b";
  meta.authors = [{ id:"a", name:"甲" }, { id:"b", name:"乙", local:{
    start:0, base:JSON.stringify(original), doc:JSON.stringify(draft), history:changes.history,
  }}];
  load(JSON.stringify(legacy));
  assert.equal(view("state").name, "我");
  assert.deepEqual(view("state").authors.map(a => a.id), ["local"]);
  load(save());
  assert.equal(JSON.parse(save()).text, "三百名");
  assert.equal(view("state").head, "C0");
  assert.equal(view("show", "D1").ref, "");
  assert.equal(show("D1"), "二百名");
  view("restore", "D1");
  assert.equal(JSON.parse(save()).text, "二百名");
  assert.equal(view("commit").head, "C1");
  assert.equal(show("C1"), "二百名");

  // Review acceptance retains the writing source.
  open("建议");
  const review = await ports.connect({ actor: "assistant-demo" }, { document: true, suggest: true, review: true });
  assert.equal((await review.suggest(1, [{ ref: await review.find("建议"), text: "正文" }])).code, "PendingReview");
  assert.equal((await review.accept(1)).code, "Accepted");
  assert.equal(view("all").commits[0].name, "AI 助手");
  await review.cancel();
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
  const checkAuthor = async name => {
    assert.equal(await page.locator("#co-name").textContent(), name);
    assert.equal(await page.locator("#collab-open").textContent(), "协作");
    await visible("co-invite");
    assert.equal(await page.locator(
      "#co-sources,#co-offline,#co-discard,#co-join,#co-resolution,#collab-pill,[data-source]"
    ).count(), 0);
    assert.doesNotMatch(await page.locator("#collaboration").textContent(), /切换|视角|离线|上线|甲|乙/);
  };
  const aiEdit = async text => {
    const code = await page.evaluate(async text => {
      const { connectText } = await import(document.querySelector('script[src$="/editor.mjs"]').src);
      const ai = await connectText({ actor:"assistant-test" }, { document:true, write:true });
      try {
        return (await ai.submit(1, [{ ref:await ai.find("三百名"), text }])).code;
      } finally { await ai.cancel(); }
    }, text);
    assert.equal(code, "Applied");
    await visible("co-ai-commit");
    await page.locator(".peer-name").filter({hasText:"AI 助手"}).waitFor();
    await page.locator(".peer-ink").first().waitFor();
  };
  const reopen = async (name, buffer) => {
    await page.waitForFunction(() => !document.querySelector("#download").disabled);
    await page.locator("#source").setInputFiles({ name:name + ".wordlite", mimeType:"application/json", buffer });
    await page.waitForFunction(name => document.getElementById("name").value === name, name);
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
    await checkAuthor("我");
    assert.equal(await page.isDisabled("#co-commit"), true);
    page.once("dialog", prompt => prompt.accept("执笔人"));
    await click("co-rename");
    await page.locator("#co-name").filter({ hasText:"执笔人" }).waitFor();
    await type("桥上还有三百名车夫。");
    await click("co-take");
    await page.locator("#co-area-label").filter({ hasText:"执笔人 第1段" }).waitFor();
    await click("co-return");
    await page.locator("#co-area-label").filter({ hasText:"当前段落分工" }).waitFor();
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
    await aiEdit("二百名");
    assert.equal(await page.locator("#co-ref").inputValue(), ref);
    assert.equal(await page.isDisabled("#co-commit"), true);
    await click("co-ai-commit");
    await waitHead("C2");
    assert.equal(await page.locator("#co-ref").inputValue(), "");
    assert.match(await page.locator("#co-history [data-commit=C2]").textContent(), /AI 助手/);
    assert.equal(await version("C2"), "桥上还有二百名车夫。");
    await click("co-compare");
    assert.equal(await page.locator("#co-text del").textContent(), "三");
    assert.equal(await page.locator("#co-text ins").textContent(), "二");
    await click("co-preview-close");
    await type("天亮时，桥上还有二百名车夫。", true);
    await click("co-commit");
    await waitHead("C3");
    const download = page.waitForEvent("download");
    await click("co-save");
    const archive = await download;
    assert.match(archive.suggestedFilename(), /\.wordlite$/);
    const saved = await readFile(await archive.path());
    await reopen("源稿", saved);
    assert.equal(await version("C3"), "天亮时，桥上还有二百名车夫。");
    await click("co-preview-close");
    await checkAuthor("执笔人");
    const size = page.viewportSize();
    await page.setViewportSize({ width:390, height:700 });
    try {
      await click("co-top");
      for (const id of ["collab-open", "co-name", "co-rename", "co-commit", "co-invite", "co-all", "co-close"]) {
        const bounds = await page.locator("#" + id).boundingBox();
        assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.y + bounds.height <= 700, id);
      }
    } finally { await page.setViewportSize(size); }
    assert.equal(await version("C2"), "桥上还有二百名车夫。");
    await page.locator("#co-links button").click();
    await page.waitForFunction(() => document.querySelector("#co-preview-title").textContent === "引用预览");
    assert.equal(await page.locator("#co-text").textContent(), "桥上还有三百名车夫。");
    await click("co-preview-close");
    await version("C1");
    page.once("dialog", prompt => prompt.accept());
    await click("co-restore");
    await page.locator("#co-preview").waitFor({ state:"hidden" });
    await aiEdit("四百名");
    await click("co-all");
    await waitHead("C5");
    assert.equal(await version("C4"), "桥上还有三百名车夫。");
    await click("co-preview-close");
    assert.equal(await version("C5"), "桥上还有四百名车夫。");
    await click("co-preview-close");
    const shortcut = page.waitForEvent("download");
    await page.locator("#ime").focus();
    await page.keyboard.press("Control+s");
    const latest = await shortcut;
    assert.equal(latest.suggestedFilename(), "源稿.wordlite");
    const current = JSON.parse(await readFile(await latest.path()));
    const { collaboration, ...oldStory } = JSON.parse(saved);
    current.collaboration.recovered = [JSON.stringify(oldStory)];
    await reopen("含旧稿的文档", Buffer.from(JSON.stringify(current)));
    assert.equal(await version("D1"), oldStory.text);
    for (const id of ["co-address", "co-copy", "co-cite"]) assert.equal(await page.isVisible("#" + id), false);
    assert.equal(await page.isEnabled("#co-restore"), true);
    await click("co-preview-close");
    await click("mode");
    for (const id of ["co-commit", "co-invite", "co-rename", "co-take"]) assert.equal(await page.isVisible("#" + id), false);
    await version("C1");
    assert.equal(await page.isVisible("#co-address"), true);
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
    console.log("Verified local and AI authors, version history, fixed references, reopen and draft recovery");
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
