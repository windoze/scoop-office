import assert from "node:assert/strict";
import { createServer } from "node:http";
import { serveOffice } from "../../../scripts/serve.mjs";

function messages(call) {
  const start = call ? {type:"tool_use", id:"use_1", name:call.name, input:{}} : {type:"text", text:""};
  return [
    {type:"message_start", message:{type:"message", role:"assistant", id:"m1", content:[],
      stop_reason:null, usage:{input_tokens:5, output_tokens:1}}},
    {type:"content_block_start", index:0, content_block:start},
    {type:"content_block_delta", index:0, delta:call ?
      {type:"input_json_delta", partial_json:call.args ? JSON.stringify(call.args) : ""} : {type:"text_delta", text:"读稿完成"}},
    {type:"content_block_stop", index:0},
    {type:"message_delta", delta:{stop_reason:call ? "tool_use" : "end_turn"}, usage:{output_tokens:4}},
    {type:"message_stop"},
  ];
}

function responses(call) {
  const at = {output_index:0, item_id:"out"};
  const start = call ? {type:"function_call", id:"out", name:call.name, arguments:"", call_id:"call_1"}
    : {type:"message", id:"out", role:"assistant", content:[]};
  const text = {type:"output_text", text:"读稿完成", annotations:[]};
  const result = {...start, status:"completed", ...(call ? {arguments:JSON.stringify(call.args)} : {content:[text]})};
  return [
    {type:"response.created", response:{object:"response", id:"res", output:[], status:"in_progress"}},
    {type:"response.output_item.added", output_index:0, item:start},
    ...(call ? [
      {type:"response.function_call_arguments.delta", ...at, delta:result.arguments},
      {type:"response.function_call_arguments.done", ...at, arguments:result.arguments},
    ] : [
      {type:"response.content_part.added", ...at, content_index:0, part:{type:"output_text", text:""}},
      {type:"response.output_text.delta", ...at, content_index:0, delta:text.text},
    ]),
    {type:"response.output_item.done", output_index:0, item:result},
    {type:"response.completed", response:{object:"response", id:"res", status:"completed", output:[result],
      usage:{input_tokens:5, output_tokens:2, total_tokens:7}}},
  ];
}

// No Access-Control headers on this server. The real browser must reach it
// via the host, including the second request with provider-specific tool IDs.
export default async function providers(page, root) {
  const visits = [];
  const upstream = createServer(async (req, res) => {
    const parts = [];
    for await (const chunk of req) parts.push(chunk);
    const body = JSON.parse(Buffer.concat(parts));
    const count = visits.filter(item => item.path === req.url).length;
    visits.push({path:req.url, headers:req.headers, body});
    // Some Messages gateways send an empty delta after the initial input:{}.
    const gateway = req.url.endsWith("/messages") && req.headers.authorization;
    const call = !body.tools?.length ? null : gateway
      ? (body.messages.length === 1 ? {name:"doc_read"} : null)
      : (count === 0 ? {name:"doc_read", args:{view:"selection"}} : null);
    res.writeHead(200, {"Content-Type":"text/event-stream"});
    for (const event of (req.url.endsWith("/messages") ? messages : responses)(call))
      res.write("event: " + event.type + "\ndata: " + JSON.stringify(event) + "\n\n");
    res.end();
  });
  await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve));
  const host = await serveOffice("http://127.0.0.1:" + upstream.address().port + "/test/v1", root);
  const origin = "http://127.0.0.1:" + host.address().port;
  try {
    const field = id => page.locator("#" + id);
    const protocolButton = value => page.locator('#ai-protocol input[value="' + value + '"]');
    const scheme = value => page.locator('#ai-auth input[value="' + value + '"]');
    const openSettings = async () => {
      await field("ai-open").click();
      await field("ai-settings").click();
      await field("ai-config").waitFor();
      assert(await field("ai-chat").isHidden());
    };
    const blank = async () => {
      for (const id of ["ai-endpoint", "ai-model", "ai-key"]) assert.equal(await field(id).inputValue(), "");
      assert.equal(await page.locator("#ai-protocol :checked, #ai-auth :checked").count(), 0);
      assert(await field("ai-auth").isVisible());
      assert(await field("ai-key-status").isHidden());
    };
    await page.goto(origin + "/?app=text");
    await openSettings();
    await blank();
    await field("ai-model").fill("unsaved");
    await field("ai-key").fill("unsaved-key");
    await page.keyboard.press("Escape");
    assert(await field("ai-input").isVisible());
    await field("ai-settings").click();
    await blank();
    await field("ai-endpoint").fill(origin + "/v1");
    await field("ai-model").fill("fixture");
    await field("ai-key").fill("local-test");
    await field("ai-apply").click();
    assert.match(await field("ai-config-error").innerText(), /协议/);
    await protocolButton("openai-responses").check();
    await field("ai-apply").click();
    assert.equal(await field("ai-subtitle").innerText(), "fixture");

    // Both forms of the public URL should reuse user preferences, not drafts.
    await page.goto(origin + "/index.html?app=text#again");
    await openSettings();
    assert.equal(await field("ai-endpoint").inputValue(), origin + "/v1");
    assert.equal(await field("ai-model").inputValue(), "fixture");
    assert(await protocolButton("openai-responses").isChecked());
    assert.equal(await field("ai-key").inputValue(), "");
    assert(await field("ai-key-status").isVisible());
    await field("ai-endpoint").fill("https://example.org");
    assert(await field("ai-key-status").isHidden());
    await field("ai-settings").click();
    await field("ai-close").click();
    assert.equal(visits.length, 0);
    await page.waitForSelector(".sheet[data-raster='1-final'] canvas");
    await field("ime").focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText("五丈原的晨雾");
    await page.keyboard.press("Control+a");
    await field("selected-count").waitFor();
    await field("ai-open").click();
    for (const protocol of ["openai-responses", "anthropic-messages"]) {
      await field("ai-settings").click();
      await protocolButton(protocol).check();
      assert(await field("ai-auth").isVisible());
      assert(await scheme("bearer").isChecked());
      if (protocol === "anthropic-messages") await scheme("x-api-key").check();
      assert.equal(await field("ai-endpoint").inputValue(), origin + "/v1");
      assert.match(await field("ai-route").innerText(), /同源/);
      const history = await field("ai-history").textContent();
      if (protocol === "openai-responses") {
        await scheme("x-api-key").check();
        await field("ai-test").click();
        await page.locator('#ai-test-status[data-state="success"]').waitFor({timeout:10000});
        const alternate = visits.pop();
        assert.equal(alternate.headers["x-api-key"], "local-test");
        assert(!alternate.headers.authorization);
        await scheme("bearer").check();
      }
      await field("ai-test").click();
      await page.locator('#ai-test-status[data-state="success"]').waitFor({timeout:10000});
      const probe = visits.pop();
      assert.equal(probe.body.stream, true);
      assert.equal(probe.headers[protocol === "anthropic-messages" ? "x-api-key" : "authorization"],
        protocol === "anthropic-messages" ? "local-test" : "Bearer local-test");
      assert(!probe.body.tools?.length);
      assert(!JSON.stringify(probe.body).includes("晨雾"));
      assert.match(JSON.stringify(probe.body), /请只回复 OK/);
      assert.equal(await field("ai-history").textContent(), history);
      await field("ai-apply").click();
      await field("ai-input").fill("看看选区");
      await field("ai-send").click();
      await field("ai-stop").waitFor({state:"hidden"});
      const anthropic = protocol === "anthropic-messages";
      const path = "/test/v1/" + (anthropic ? "messages" : "responses");
      const calls = visits.filter(v => v.path === path);
      assert.equal(calls.length, 2, protocol + " " + await field("ai-history").innerText());
      const [a, b] = calls;
      assert.equal(a.headers[anthropic ? "x-api-key" : "authorization"], anthropic ? "local-test" : "Bearer local-test");
      if (anthropic) assert.equal(a.headers["anthropic-version"], "2023-06-01");
      assert.equal(a.body.stream, true);
      assert(!JSON.stringify(a.body).includes("晨雾"));
      const returned = anthropic ? b.body.messages.at(-1).content[0] : b.body.input.at(-1);
      assert.equal(anthropic ? returned.tool_use_id : returned.call_id, anthropic ? "use_1" : "call_1");
      assert.match(JSON.stringify(returned), /五丈原的晨雾/);
      assert.match(await field("ai-history").innerText(), /读稿完成/);
      await page.locator(".peer-caret").waitFor();
      assert.equal(await page.locator(".peer-ink").count(), 0);
    }
    await field("ai-settings").click();
    assert(await scheme("x-api-key").isChecked());
    assert.match(await field("ai-bearer-info").innerText(), /ANTHROPIC_AUTH_TOKEN/);
    await scheme("bearer").check();
    assert.match(await field("ai-bearer-info").innerText(), /无需加 Bearer 前缀/);
    await field("ai-model").fill("fixture[1m]");
    await field("ai-test").click();
    await page.locator('#ai-test-status[data-state="success"]').waitFor({timeout:10000});
    const verifyBearer = visit => {
      assert.equal(visit.path, "/test/v1/messages");
      assert.equal(visit.headers.authorization, "Bearer local-test");
      assert(!visit.headers["x-api-key"]);
      assert.equal(visit.headers["anthropic-version"], "2023-06-01");
      assert.equal(visit.body.model, "fixture");
    };
    verifyBearer(visits.at(-1));
    await field("ai-apply").click();
    const beforeRead = visits.length;
    await field("ai-input").fill("读一下文档");
    await field("ai-send").click();
    await field("ai-stop").waitFor({state:"hidden"});
    const reads = visits.slice(beforeRead);
    assert.equal(reads.length, 2, await field("ai-history").innerText());
    reads.forEach(verifyBearer);
    const followUp = reads[1].body.messages;
    assert.deepEqual(followUp.at(-2).content[0].input, {});
    assert.equal(followUp.at(-1).content[0].tool_use_id, "use_1");
    assert.match(JSON.stringify(followUp.at(-1)), /五丈原的晨雾/);
    assert.match(await field("ai-history").innerText(), /读稿完成/);
    await page.reload();
    await openSettings();
    assert(await scheme("bearer").isChecked());
    assert.equal(await field("ai-model").inputValue(), "fixture[1m]");
    await field("ai-model").fill("fixture");
    await field("ai-apply").click();
    await field("ai-settings").click();
    await field("ai-clear-key").click();
    assert(await field("ai-key-status").isHidden());
    await page.reload();
    await openSettings();
    assert(await field("ai-key-status").isHidden());
    assert.equal(await field("ai-model").inputValue(), "fixture");
    await field("ai-key").fill("second-key");
    await field("ai-apply").click();
    await field("ai-settings").click();
    await field("ai-key").fill("unsaved-key");
    await field("ai-endpoint").fill("https://example.org/v1");
    assert.equal(await field("ai-key").inputValue(), "");
    assert(await field("ai-key-status").isHidden());
    await field("ai-apply").click();
    await field("ai-settings").click();
    assert(await field("ai-key-status").isHidden());
    const storedName = await page.evaluate(() => Object.keys(localStorage).find(k => k.startsWith("scoop-office.model.")));
    assert(storedName);
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).key, storedName), "");
    const second = page.waitForEvent("popup");
    await page.evaluate(() => { window.open("/?app=text", "_blank"); });
    const other = await second;
    try {
      await other.locator("#ai-open").click();
      assert.equal(await other.locator("#ai-subtitle").innerText(), "fixture");
      await other.locator("#ai-settings").click();
      await other.locator("#ai-model").fill("shared");
      await other.locator('#ai-protocol input[value="openai-chat"]').check();
      await other.locator('#ai-auth input[value="x-api-key"]').check();
      await other.locator("#ai-apply").click();
      await page.waitForFunction(() => document.getElementById("ai-model").value === "shared");
      assert(await scheme("x-api-key").isChecked());
      assert(await protocolButton("openai-chat").isChecked());
      await field("ai-clear").click();
      await other.getByText("未配置模型", { exact:true }).waitFor();
    } finally {
      await other.close();
    }
    assert.equal(await page.evaluate(key => localStorage.getItem(key), storedName), null);
    // Migrate this installation's pre-global storage key, including explicit auth.
    const legacy = { address:origin + "/v1", model:"migrated", key:"", protocol:"openai-chat", auth:"x-api-key" };
    await page.evaluate(value => localStorage.setItem("scoop-office.model.v1:/", JSON.stringify(value)), legacy);
    await page.reload();
    await openSettings();
    assert(await scheme("x-api-key").isChecked());
    assert.equal(await field("ai-model").inputValue(), "migrated");
    assert.equal(await page.evaluate(() => localStorage.getItem("scoop-office.model.v1:/")), null);
    await field("ai-clear").click();
    await page.evaluate(key => localStorage.setItem(key, "{broken"), storedName);
    await page.reload();
    await openSettings();
    await blank();
    await page.evaluate(() => Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("blocked", "SecurityError"); }
    }));
    await field("ai-endpoint").fill(origin + "/v1");
    await field("ai-model").fill("temporary");
    await protocolButton("openai-chat").check();
    await field("ai-apply").click();
    assert.match(await field("ai-notice").innerText(), /仅在本页/);
    assert.equal(await field("ai-subtitle").innerText(), "temporary");
    console.log("Verified empty first use, reload, cancel, clear, endpoint changes and restricted storage");
    console.log("Verified Responses and Messages through the same-origin proxy, without upstream CORS");
  } finally {
    host.closeAllConnections();
    host.close();
    upstream.closeAllConnections();
    upstream.close();
  }
}
