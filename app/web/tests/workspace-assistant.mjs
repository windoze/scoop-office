import { switchDocument } from "./support.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";

// Only the provider is substituted. Real client streaming, tool dispatch,
// authorship, history and undo run through the shipped browser modules.
export async function workspaceAssistant(page, url) {
  const requests = [], receipts = [], reads = [];
  let planned;
  const service = createServer(async (req,res) => {
    res.setHeader("Access-Control-Allow-Origin", new URL(url).origin);
    res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers","Authorization, Content-Type");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    let payload = "";
    for await (const data of req) payload += data;
    const body = JSON.parse(payload);
    requests.push(body);
    res.writeHead(200,{"Content-Type":"text/event-stream"});
    const last = body.messages.at(-1);
    const send = (delta,finish_reason) => res.write("data: "+JSON.stringify({
      choices:[{index:0,delta,finish_reason}]
    })+"\n\n");
    function tool(name,args,id = name) {
      send({tool_calls:[{index:0,id,type:"function",function:{name,arguments:JSON.stringify(args)}}]},"tool_calls");
    }
    if (body.model === "history-test") {
      if (last.role === "user") tool("doc_read",{},"first");
      else if (last.tool_call_id === "first") {
        send({tool_calls:["page","activity"].map((id,index) => ({
          index, id, type:"function", function:{ name:"doc_read",arguments:"{}" },
        }))},"tool_calls");
      } else send({content:"查阅完毕"},"stop");
    } else if (last.role === "user") tool("doc_read",{});
    else if (last.tool_call_id === "doc_read") {
      const doc = JSON.parse(last.content);
      reads.push(doc);
      const operations = doc.workbook ? [
        {op:"number",cell:"A1",value:"21"},
        {op:"formula",cell:"B1",value:"=A1*2"},
        {op:"freeze",frozenRows:1}
      ] : [
        {op:"add",slide:1,text:"协作演示稿",x:30,y:60},
        {op:"notes",slide:1,text:"先介绍目标。"},
        {op:"add_slide",slide:2,layout:"twoObj"}
      ];
      planned = {version:doc.version,summary:"写入本次修改",operations,
        inspect:doc.workbook ? {range:"B1"} : {view:"objects",slide:2}};
      tool("doc_edit",{...planned,preview:true},"preview");
    } else if (last.tool_call_id === "preview") {
      const reply = JSON.parse(last.content);
      receipts.push(reply);
      tool("doc_edit",planned);
    } else {
      receipts.push(JSON.parse(last.content));
      send({content:"处理完毕"},"stop");
    }
    res.end("data: [DONE]\n\n");
  });
  await new Promise(resolve => service.listen(0,"127.0.0.1",resolve));
  try {
    await page.addInitScript(port => {
      localStorage.setItem("scoop-office.model.v1",JSON.stringify({
        address:"http://127.0.0.1:"+port+"/v1",model:"test",key:"local-replay",protocol:"openai-chat",auth:"bearer"
      }));
    },service.address().port);
    await page.goto(url+"?app=sheet");
    await page.waitForSelector('[data-cell="A1"]');
    for (const family of ["sheet","slide"]) {
      await switchDocument(page, family);
      await page.click("#files");
      await page.click("#file-new");
      await page.locator("#download:enabled").waitFor();
      await page.click("#ai-open");
      assert.equal(await page.innerText("#ai-title"),family === "sheet" ? "表格助手" : "演示助手");
      assert.equal(await page.locator("#ai-history").textContent(),"");
      assert.equal(await page.innerText("#ai-subtitle"),"test");
      await page.fill("#ai-input",family==="sheet"?"表格任务":"演示任务");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => !document.querySelector("#ai-send").hidden);
      const answer = await page.textContent("#ai-history");
      assert(receipts.at(-1)?.applied && receipts.at(-1)?.committed, JSON.stringify({answer,reads,receipts}));
      const preview = receipts.at(-2);
      assert(preview.ok && !preview.applied && preview.details, JSON.stringify(preview));
      assert.deepEqual(preview.inspect, receipts.at(-1).inspect);
      if (family === "sheet") {
        assert.equal(preview.inspect.cells[0].value,"42");
        assert.equal(preview.inspect.frozenRows,1);
      } else assert.equal(preview.inspect.objects.length,3);
      assert(answer.includes("写入本次修改"),answer);
      assert.equal(await page.locator(".ai-receipt").count(),1);
      const saved = await page.locator(".ai-receipt button").innerText();
      assert.equal(saved,"查看版本");
      const value = async () => family==="sheet"
        ? (await page.locator('#surface [data-cell="B1"]').textContent()) === "42"
        : (await page.textContent("#surface")).includes("协作演示稿");
      assert(await value(),family);
      await page.click("#panel-undo");
      assert(!await value(),family);
      await page.click("#panel-redo");
      assert(await value(),family);
      await page.click(".ai-receipt button");
      await page.locator("#co-preview[open]").waitFor();
      assert.match(await page.innerText("#co-preview-title"),/C1.*AI 助手/);
      if (family === "sheet") {
        const preview = page.locator("#co-preview");
        const tab = preview.locator(".book-tabs button[aria-pressed=true]");
        assert.equal(await tab.innerText(),"工作表 1");
        await tab.click();
        assert.equal(await preview.locator('[data-cell="B1"]').textContent(),"42");
        assert.equal(await preview.locator(".book-tabs [title=添加工作表]").count(),0);
      }
      await page.click("#co-preview-close");
      assert(!await page.locator("#co-preview").isVisible());
      assert(await value(),family);
    }
    assert.equal(reads.length,2);
    assert(reads[0].workbook && reads[1].presentation);
    assert.equal(requests.length,8);
    assert(!JSON.stringify(requests[4]).includes("表格任务"));
    assert(!JSON.stringify(requests[0]).includes("河岸街区"));
    assert.equal(receipts.length,4);
    // A long continuation may drop an old result only together with its call.
    // Keep the original request and both calls in the latest parallel batch.
    const answer = await page.evaluate(async port => {
      const entry = document.querySelector('script[src$="/editor.mjs"]').src;
      const { connection, converse } = await import(new URL("assistant-chat.mjs", entry));
      const config = connection("http://127.0.0.1:"+port+"/v1","history-test","local-replay");
      return converse(config, {
        system:"核对文稿", messages:[{role:"user",content:"请继续阅读"}],
        tools:[{name:"doc_read",description:"查看",parameters:{type:"object",properties:{}}}],
      }, {
        signal:AbortSignal.timeout(30000), beforeStep(){}, append(){},
        invoke:() => ({text:"段".repeat(24000)}),
      });
    },service.address().port);
    assert.equal(answer,"查阅完毕");
    const messages = requests.at(-1).messages;
    assert(messages.some(m => m.role === "user" && m.content === "请继续阅读"));
    assert.deepEqual(messages.flatMap(m => m.tool_calls?.map(t => t.id) ?? []),["page","activity"]);
    assert.deepEqual(messages.filter(m => m.role === "tool").map(m => m.tool_call_id),["page","activity"]);
    console.log("Verified AI cell, formula, text box, notes, revision, undo/redo and isolated conversations");
  } finally { service.closeAllConnections(); service.close(); }
}
