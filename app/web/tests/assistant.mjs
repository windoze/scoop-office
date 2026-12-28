import { testConnection } from "./probe.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";

// Use the real network adapter, WASM editor, document tools and undo stack.
// Only the model's choice of the next tool is scripted.
export default async function assistant(page, url) {
  const selected = "如果诸葛亮没有死在五丈原，历史会如何发展";
  const title = "风起五丈原";
  const hiddenText = "这段不在选区，也不在开头";
  const documentText = [title, selected, hiddenText].join("\n");
  const requests = [], errors = [];
  const onError = error => errors.push(String(error));
  page.on("pageerror", onError);
  const service = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", new URL(url).origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Api-Key");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push(body);
    const accepted = body.model === "api-key-test"
      ? req.headers["x-api-key"] === "local-replay" && !req.headers.authorization
      : req.headers.authorization === "Bearer local-replay" && !req.headers["x-api-key"];
    if (!accepted) return res.writeHead(401).end();
    const last = body.messages.at(-1);
    if (last.content === "模拟故障") return res.writeHead(503).end();
    res.writeHead(200, { "Content-Type":"text/event-stream" });
    const event = (delta, finish_reason = null) =>
      res.write("data: " + JSON.stringify({ choices:[{ index:0, delta, finish_reason }] }) + "\n\n");
    function tool(name, args) {
      const text = JSON.stringify(args);
      event({ tool_calls:[{index:0, id:name, type:"function", function:{ name, arguments:text.slice(0, 3) }}] });
      event({ tool_calls:[{index:0, function:{arguments:text.slice(3)}}] }, "tool_calls");
    }
    if (last.content === "等待" || body.model === "slow-test") {
      event({ content:"尚未结束" });
      return;
    }
    if (body.model === "unexpected-call") tool("doc_read", {});
    else if (last.content === "对，写个大纲") tool("doc_read", {});
    else if (last.content === "看看选区") tool("doc_read", { view:"selection" });
    else if (last.content === "协作状态") tool("doc_activity", {});
    else if (last.tool_call_id === "doc_read" && JSON.parse(last.content).opening) {
      tool("doc_edit", { version:JSON.parse(last.content).version, summary:"大纲", operations:[
        { op:"after", paragraph:2, text:"一、秋雨\n二、渡口" },
      ] });
    } else event({ content:"已核对。" }, "stop");
    res.end("data: [DONE]\n\n");
  });
  await new Promise(resolve => service.listen(0, "127.0.0.1", resolve));
  const size = page.viewportSize();
  const locator = selector => page.locator(selector);
  const field = id => locator("#" + id);
  const click = id => field(id).click();
  const wait = predicate => page.waitForFunction(predicate, null);
  const keys = key => page.keyboard.press(key);
  async function send(question) {
    await field("ai-input").fill(question);
    await keys("Enter");
    await wait(() => document.getElementById("ai-stop").hidden && !document.getElementById("ai-input").value);
  }
  async function select() {
    await click("search");
    await field("query").fill(selected);
    await click("next");
    await field("selected-count").waitFor();
    await click("dismiss");
  }
  try {
    await page.goto(url + "?app=text");
    await wait(() => document.querySelector(".sheet[data-raster='1-final'] canvas")?.width);
    const paths = await page.evaluate(async () => {
      const entry = document.querySelector('script[src$="/editor.mjs"]').src;
      const { connection } = await import(new URL("assistant-chat.mjs", entry));
      return ["/", "/v1", "/custom/", "/v1/chat/completions/"].map(path =>
        new URL(connection(location.origin + path, "local-test", "").endpoint).pathname);
    });
    assert.deepEqual(paths, ["/v1/chat/completions", "/v1/chat/completions", "/custom/chat/completions", "/v1/chat/completions"]);
    await field("ime").focus();
    await keys("Control+a");
    await page.keyboard.insertText(documentText);
    await wait(() => document.getElementById("paper").dataset.generation === "2");
    const observe = () => page.evaluateHandle(async () => {
      const { connectText } = await import(document.querySelector('script[src$="/editor.mjs"]').src);
      return connectText({ actor: "assistant-observer" }, { document: true });
    });
    const observer = await observe();
    const read = () => observer.evaluate(async port => (await port.read()).text);
    assert.equal(await read(), documentText);
    const observerVersion = await observer.evaluate(async port => {
      const {revision} = await port.read();
      const result = await port.setCursor(await port.find("五丈原，"));
      if (result.code !== "OK") throw Error(result.code);
      return revision;
    });
    await locator(".peer-name").filter({hasText:"AI 助手"}).waitFor();
    assert.equal(await observer.evaluate(async port => (await port.read()).revision), observerVersion);
    await observer.evaluate(port => port.setCursor(null));
    await locator(".peer-caret").waitFor({state:"hidden"});
    await select();
    await click("ai-open");
    assert(await field("ai-send").isDisabled());
    await click("ai-settings");
    await field("ai-endpoint").fill("http://127.0.0.1:" + service.address().port + "/v1");
    await field("ai-model").fill("local-test");
    await field("ai-key").fill("local-replay");
    await page.locator('#ai-protocol input[value="openai-chat"]').check();
    const saved = () => page.evaluate(() => JSON.stringify(localStorage));
    const previous = await saved();
    await testConnection(page, "success");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].stream, true);
    assert.equal(requests[0].messages.length, 1);
    assert.equal(requests[0].messages[0].role, "user");
    assert.equal(requests[0].messages[0].content, "请只回复 OK。");
    assert(!requests[0].tools?.length);
    assert(!JSON.stringify(requests).includes(title));
    assert(!JSON.stringify(requests).includes(selected));
    await field("ai-key").fill("invalid");
    assert.equal(await field("ai-test-status").getAttribute("data-state"), "");
    await testConnection(page, "error");
    assert.match(await field("ai-test-status").innerText(), /401/);
    await field("ai-key").fill("local-replay");
    await field("ai-model").fill("unexpected-call");
    await testConnection(page, "error");
    assert.equal(requests.length, 3);
    await field("ai-model").fill("api-key-test");
    await page.locator('#ai-auth input[value="x-api-key"]').check();
    await testConnection(page, "success");
    await page.locator('#ai-auth input[value="bearer"]').check();
    assert.equal(await read(), documentText);
    await field("ai-model").fill("slow-test");
    const startStreamingProbe = async () => {
      const response = page.waitForResponse(r =>
        r.request().method() === "POST" && r.url().endsWith("/chat/completions"));
      await click("ai-test");
      assert.equal((await response).status(), 200);
      assert.equal(await field("ai-test-status").getAttribute("data-state"), "pending");
    };
    await startStreamingProbe();
    await click("ai-test");
    assert.equal(await field("ai-test-status").getAttribute("data-state"), "");
    await startStreamingProbe();
    await field("ai-model").fill("local-test");
    assert.equal(await field("ai-test").innerText(), "测试连接");
    assert.equal(await saved(), previous);
    assert.equal(await field("ai-history").locator("*").count(), 0);
    const beforeApply = requests.length;
    await click("ai-apply");
    assert.equal(requests.length, beforeApply);
    requests.length = 0;
    assert.match(await field("ai-author-scope").innerText(), /诸葛亮/);
    await send("对，写个大纲");
    await locator(".peer-name").filter({ hasText:"AI 助手" }).waitFor();
    await locator(".peer-ink").nth(1).waitFor();
    assert.equal(await locator(".peer-caret").count(), 1);
    assert.equal(await locator(".ai-message:empty").count(), 0);
    assert.equal(requests.length, 3);
    assert.deepEqual(requests[0].tools.map(t => t.function.name).sort(),
      ["doc_activity", "doc_edit", "doc_history", "doc_layout", "doc_read"]);
    assert.equal(requests[0].messages.at(-1).content, "对，写个大纲");
    assert(!JSON.stringify(requests[0]).includes(title));
    assert(!JSON.stringify(requests[0]).includes(selected));
    const overview = JSON.parse(requests[1].messages.at(-1).content);
    assert.equal(overview.opening, title);
    assert.equal(overview.selected, selected);
    assert(!JSON.stringify(requests).includes(hiddenText));
    assert.equal(JSON.parse(requests[2].messages.at(-1).content).committed, true);
    assert.equal(await read(), [title, selected, "一、秋雨", "二、渡口", hiddenText].join("\n"));
    assert.equal(await field("ai-author-scope").innerText(), "已选「" + selected + "」");
    await locator(".ai-receipt button").click();
    await field("co-preview").waitFor();
    assert.match(await field("co-preview-title").innerText(), /AI 助手/);
    await click("co-preview-close");
    await click("collab-open");
    await select();
    await click("ai-bind");
    await send("看看选区");
    const scope = JSON.parse(requests.at(-1).messages.at(-1).content);
    assert.equal(scope.selected, selected);
    assert(!JSON.stringify(requests.at(-1)).includes(title));
    await click("ai-hold");
    await field("ai-taken").waitFor();
    await click("ai-close");
    await click("ai-open");
    await send("协作状态");
    const activity = JSON.parse(requests.at(-1).messages.at(-1).content);
    assert(!JSON.stringify(activity).includes(title));
    assert.deepEqual(activity.contributors.map(a => a.id), ["local", "ai"]);
    assert.equal(activity.contributors[0].responsible_for[0].from, 2);
    await click("ai-return");
    await field("ai-taken").waitFor({state:"hidden"});
    await field("ai-input").fill("等待");
    await click("ai-send");
    await page.getByText("尚未结束", { exact:true }).waitFor();
    await click("ai-close");
    await click("ai-stop-all");
    await click("ai-open");
    await page.getByText("生成已停止。", { exact:true }).waitFor();
    await send("你好");
    assert.equal(requests.at(-1).messages.at(-1).content, "你好");
    assert(!JSON.stringify(requests.at(-1)).includes(selected));
    assert(!JSON.stringify(requests.at(-1)).includes("尚未结束"));
    await field("ai-input").fill("模拟故障");
    await click("ai-send");
    await locator(".ai-note").filter({hasText:"HTTP 503"}).waitFor();
    await field("ai-input").fill("保留草稿");
    await keys("Shift+Enter");
    assert.equal(await field("ai-input").inputValue(), "保留草稿\n");
    await page.setViewportSize({ width:390, height:700 });
    for (const id of ["ai-hold","ai-return","ai-send","ai-input","ai-close"]) {
      const rect = await field(id).boundingBox();
      assert(rect && rect.x >= 0 && rect.x + rect.width <= 390 && rect.y + rect.height <= 700, id);
    }
    assert.deepEqual(errors, []);
    console.log("Verified tool-driven reading, selection, activity, signed edits, cancellation, failure and mobile composer");
  } finally {
    await page.setViewportSize(size);
    await page.evaluate(() => { window.onbeforeunload = null; });
    page.off("pageerror", onError);
    service.closeAllConnections();
    service.close();
  }
}
