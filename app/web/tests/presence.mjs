import assert from "node:assert/strict";

// Select a line far from both the first and the last page. Reflowing the
// beginning of the document should not move this line on screen or extend it.
export default async function presence(page, url) {
  const endpoint = new URL("/v1", url).href;
  const api = endpoint + "/chat/completions";
  const field = id => page.locator("#" + id);
  const click = id => field(id).click();
  const target = "渡口第七十三夜";
  const paragraph = i => i === 72 ? target : "营地的消息 " + (i + 1);
  const original = Array.from({length:150}, (_, i) => paragraph(i)).join("\n");
  const addition = Array.from({length:36}, (_, i) => "新写的前文 " + i).join("\n");
  await page.route(api, async route => {
    const last = route.request().postDataJSON().messages.at(-1);
    const call = (name, args) => ({tool_calls:[{type:"function", id:name, index:0,
      function:{name, arguments:JSON.stringify(args)}}]});
    const delta = last.role === "user" ? call("doc_read", {view:"selection"})
      : last.tool_call_id === "doc_read" ? call("doc_edit", {version:JSON.parse(last.content).version,
        summary:"补写前文", operations:[{op:"before", paragraph:1, text:addition}]})
      : {content:"已写入"};
    const event = {id:"presence", choices:[{index:0, delta, finish_reason:delta.tool_calls ? "tool_calls" : "stop"}]};
    await route.fulfill({contentType:"text/event-stream",
      body:"data: " + JSON.stringify(event) + "\n\ndata: [DONE]\n\n"});
  });
  try {
    await page.goto(url + "?app=text");
    await page.waitForSelector(".sheet[data-raster='1-final'] canvas");
    await field("ime").focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText(original);
    await page.waitForSelector(".sheet[data-raster='2-final'] canvas");
    await click("ai-open");
    await click("ai-settings");
    await field("ai-endpoint").fill(endpoint);
    await field("ai-model").fill("mock");
    await page.locator('#ai-protocol input[value="openai-chat"]').check();
    await click("ai-apply");
    await click("search");
    await field("query").fill(target);
    await click("next");
    await field("selected-count").waitFor();
    await click("dismiss");
    await page.waitForSelector(".selection");
    const measure = () => page.evaluate(() => {
      const selected = document.querySelector(".selection");
      const view = document.getElementById("viewport");
      return { y:selected?.getBoundingClientRect().y, top:view.scrollTop,
        page:selected?.parentElement.dataset.page };
    });
    await page.evaluate(() => document.querySelector(".selection").scrollIntoView({block:"center"}));
    await page.waitForFunction(() => document.querySelector(".selection")?.parentElement.dataset.raster === "2-final");
    const before = await measure();
    await field("ai-input").fill("请在开头插入一页前文");
    await click("ai-send");
    await field("ai-stop").waitFor({state:"hidden"});
    await page.locator(".ai-receipt").waitFor();
    await page.waitForFunction(() => document.querySelector(".selection")?.parentElement.dataset.raster === "3-final");
    const after = await measure();
    assert.match(await field("ai-author-scope").innerText(), new RegExp(target));
    assert(+after.page > +before.page && after.top > before.top, JSON.stringify({before, after}));
    assert(Math.abs(after.y - before.y) < 3, JSON.stringify({before, after}));
    await field("viewport").evaluate(v => { v.scrollTop = 0; });
    await page.locator(".peer-ink").first().waitFor();
    await page.locator(".peer-name").filter({hasText:"AI 助手"}).first().waitFor();
    assert.equal(await page.locator("#thumbs .peer-ink").count(), 0);
    console.log("Viewport held while a contributor inserted 36 paragraphs", {before, after});
  } finally {
    await page.unroute(api);
    await page.evaluate(() => { window.onbeforeunload = null; });
  }
}
