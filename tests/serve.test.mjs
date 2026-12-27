import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connection, viaLauncher } from "../app/web/web/assistant-chat.mjs";
import { serveOffice, servePersonalOffice } from "../scripts/serve.mjs";

test("personal mode keeps credentials out of the page and only uses them with the owner's model", async t => {
  const calls = [];
  const model = createServer((req, res) => {
    calls.push([req.url, req.headers.authorization]);
    req.resume();
    res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
  });
  await new Promise(resolve => model.listen(0, "127.0.0.1", resolve));
  t.after(() => model.close());
  const home = await mkdtemp(join(tmpdir(), "scoop-office-test-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const folder = join(home, ".config/scoop-office");
  await mkdir(folder, { recursive: true });
  const endpoint = "http://127.0.0.1:" + model.address().port + "/v1";
  await writeFile(join(folder, "ai.json"), JSON.stringify({ endpoint, key: "test-only", model: "local-test" }));
  const office = await servePersonalOffice("app/web/web", 0, home);
  t.after(() => office.close());
  const origin = "http://127.0.0.1:" + office.address().port;
  const html = await (await fetch(origin)).text();
  assert.doesNotMatch(html, /office-local-|local-test/);
  assert(!html.includes("test-only") && !html.includes(endpoint));
  const post = (model, site = origin) => fetch(origin + "/v1/chat/completions", {
    method: "POST", headers: { "Content-Type": "application/json", origin: site },
    body: JSON.stringify({ model }),
  });
  assert.equal((await post("local-test", "https://example.org")).status, 403);
  assert.equal((await post("other")).status, 200);
  assert.equal((await post("local-test")).status, 200);
  assert.deepEqual(calls, [["/v1/chat/completions", undefined], ["/v1/chat/completions", "Bearer test-only"]]);
});

test("local model forwarding accepts only same-origin chat requests to the configured endpoint", async t => {
  const calls = [];
  const model = createServer(async (req, res) => {
    const chunks = [];
    for await (const data of req) chunks.push(data);
    calls.push({ path: req.url, headers: req.headers, body: JSON.parse(Buffer.concat(chunks)) });
    if (calls.length === 2) return res.writeHead(401).end("private diagnostic");
    if (calls.length === 3) return res.writeHead(302, { Location: "/other" }).end();
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: example\n\n");
    res.end("data: [DONE]\n\n");
  });
  await new Promise(resolve => model.listen(0, "127.0.0.1", resolve));
  t.after(() => model.close());
  const office = await serveOffice("http://127.0.0.1:" + model.address().port + "/v1", "app/web/web");
  t.after(() => office.close());
  const origin = "http://127.0.0.1:" + office.address().port;
  const headers = {
    "Content-Type": "application/json", authorization: "Bearer local-test", cookie: "not-forwarded",
  };
  const chat = (site, path = "/v1/chat/completions") => fetch(origin + path, {
    method: "POST", headers: { ...headers, origin: site }, body: '{"stream":true}',
  });
  assert.equal((await fetch(origin + "/")).status, 200);
  assert.equal((await fetch(origin + "/editor.mjs")).status, 404);
  assert.equal((await chat("https://example.org")).status, 403);
  assert.equal((await chat(origin, "/v1/models")).status, 405);
  assert.equal(calls.length, 0);
  assert.equal(await (await chat(origin)).text(), "data: example\n\ndata: [DONE]\n\n");
  assert.equal(calls[0].path, "/v1/chat/completions");
  assert.equal(calls[0].headers.authorization, headers.authorization);
  assert.equal(calls[0].headers.cookie, undefined);
  assert.deepEqual(calls[0].body, { stream: true });
  const denied = await chat(origin);
  assert.equal(denied.status, 401);
  assert.equal(await denied.text(), "");
  assert.equal((await chat(origin)).status, 502);
  assert.equal(calls.length, 3);
});

test("loopback relay uses only fixed routes and never lends the personal key to another API", async t => {
  const home = await mkdtemp(join(tmpdir(), "office-relay-"));
  t.after(() => rm(home, { recursive:true, force:true }));
  const dir = join(home, ".config/scoop-office");
  await mkdir(dir, {recursive:true});
  await writeFile(join(dir, "ai.json"), JSON.stringify({
    endpoint:"https://model.example.org/custom/v1/messages",
    protocol:"anthropic-messages", model:"fixture", key:"preset-only",
  }));
  const host = await servePersonalOffice("app/web/web", 0, home);
  t.after(() => host.close());
  const origin = "http://127.0.0.1:" + host.address().port;
  const local = globalThis.fetch;
  const visits = [];
  // Only the test's loopback client uses the network.
  t.mock.method(globalThis, "fetch", async (url, options) => {
    visits.push({url, headers:new Headers(options.headers)});
    return new Response("data: [DONE]\n\n", {headers:{"content-type":"text/event-stream"}});
  });
  const call = (url, headers = {}) => local(url, {
    method:"POST", headers:{"Content-Type":"application/json", origin, ...headers},
    body:JSON.stringify({model:"fixture", stream:true}),
  });
  const html = await (await local(origin)).text();
  assert.doesNotMatch(html, /office-local-|fixture/);
  assert(!html.includes("preset-only"));
  for (const path of ["/api/model/x/v1/messages", "/v1/messages?url=https://other.org", "/api/model/anthropic/v1/responses"])
    assert.equal((await call(origin + path)).status, 405);
  assert.equal((await call(origin + "/v1/messages", {origin:"null"})).status,403);
  assert.equal(visits.length, 0);
  await call(origin + "/v1/messages");
  assert.equal(visits[0].url, "https://model.example.org/custom/v1/messages");
  assert.equal(visits[0].headers.get("x-api-key"),"preset-only");
  await call(origin + "/v1/responses");
  assert.equal(visits[1].url, "https://model.example.org/custom/v1/responses");
  assert(!visits[1].headers.has("authorization"));
  for (const [protocol, base] of [
    ["openai-responses", "https://api.openai.com/v1/responses"],
    ["openai-chat", "https://api.openai.com/v1/chat/completions"],
    ["anthropic-messages", "https://api.anthropic.com/v1/messages"],
  ]) {
    const config = connection(base, "fixture", "", protocol);
    assert.equal(viaLauncher(config, null).endpoint, base);
    const {endpoint} = viaLauncher(config, origin);
    assert.equal(new URL(endpoint).origin, origin);
    await call(endpoint);
    const last = visits.at(-1);
    assert.equal(last.url, base);
    assert(!last.headers.has("x-api-key") && !last.headers.has("authorization"));
  }
});
