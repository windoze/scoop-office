/** Local development only. Serve a built site with fixed same-origin
 * destinations for model servers that do not implement CORS. */
import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { pipeline } from "node:stream/promises";
import { connection, routes, official } from "../app/web/web/assistant-chat.mjs";

const types = {
  ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8",
  ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml",
  ".otf": "font/otf", ".ttf": "font/ttf", ".zip": "application/zip", ".txt": "text/plain",
};

async function chat(req, res, { url, bearerUrl, preset, protocol }) {
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json")
    return res.writeHead(415).end();
  const chunks = [];
  let size = 0;
  for await (const data of req) {
    size += data.length;
    if (size > 4 * 1024 * 1024) return res.writeHead(413).end();
    chunks.push(data);
  }
  // Use a locally configured key only for its own endpoint and model.
  const body = Buffer.concat(chunks);
  const headers = { "Content-Type": "application/json" };
  const messages = protocol === "anthropic-messages";
  if (messages) headers["anthropic-version"] = "2023-06-01";
  if (req.headers.authorization && req.headers["x-api-key"]) return res.writeHead(400).end();
  const bearer = req.headers.authorization ||
    (!req.headers["x-api-key"] && preset?.protocol === protocol && preset.auth === "bearer");
  const auth = bearer ? "authorization" : "x-api-key";
  if (req.headers[auth]) headers[auth] = req.headers[auth];
  else if (preset?.key && protocol === preset.protocol) {
    let model;
    try { model = JSON.parse(body)?.model; }
    catch { return res.writeHead(400).end(); }
    const ownerModel = messages && bearer ? preset.model.replace(/\[1m\]$/, "").trim() : preset.model;
    if (model === ownerModel) headers[auth] = bearer ? "Bearer " + preset.key : preset.key;
  }
  const stop = new AbortController();
  res.once("close", () => stop.abort());
  const response = await fetch(bearer && bearerUrl ? bearerUrl : url, {
    method: "POST", headers, body, redirect: "error",
    signal: AbortSignal.any([stop.signal, AbortSignal.timeout(180000)]),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    return res.writeHead(response.ok ? 502 : response.status).end();
  }
  const json = response.headers.get("content-type")?.startsWith("application/json");
  res.writeHead(200, { "Content-Type": json ? "application/json" : "text/event-stream" });
  await pipeline(response.body, res);
}

export async function servePersonalOffice(directory = "build/web", port = 0, home = homedir()) {
  const file = resolve(home, ".config/scoop-office/ai.json");
  const settings = JSON.parse(await readFile(file, "utf8"));
  if (typeof settings.model !== "string" || !settings.model.trim() || /[<>&"\r\n]/.test(settings.model))
    throw Error("请检查本机模型名称");
  const preset = connection(settings.endpoint, settings.model, settings.key || "", settings.protocol, settings.auth);
  return serveAt(preset.endpoint, directory, port, preset);
}

export async function serveOffice(model, directory = "build/web", port = 0) {
  return serveAt(model, directory, port);
}

async function serveAt(endpoint, directory, port, preset) {
  const root = await realpath(directory);
  const targets = new Map();
  for (const [protocol, path] of routes) {
    const [host, base] = official.get(protocol);
    if (endpoint) {
      const url = connection(endpoint, "local", "", protocol).endpoint;
      const bearerUrl = protocol === "anthropic-messages"
        ? connection(endpoint, "local", "", protocol, "bearer").endpoint : url;
      targets.set("/v1" + path, { url, bearerUrl, protocol, preset });
    }
    targets.set("/api/model/" + host + "/v1" + path, { url:base + path, protocol });
  }
  const server = createServer(async (req, res) => {
    const host = "127.0.0.1:" + server.address().port;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    if (req.headers.host !== host) return res.writeHead(403).end();
    try {
      const route = targets.get(req.url);
      if (req.method === "POST" && route) {
        if (req.headers.origin !== "http://" + host) return res.writeHead(403).end();
        await chat(req, res, route);
        return;
      }
      if (req.method !== "GET") return res.writeHead(405).end();
      const path = new URL(req.url, "http://" + host).pathname;
      if (path !== "/" && path !== "/index.html" && !/^\/releases\/[a-f0-9]{24}\//.test(path))
        return res.writeHead(404).end();
      const file = await realpath(resolve(root, path === "/" ? "index.html" : "." + path));
      const type = types[extname(file)];
      if (!type || !file.startsWith(root + sep)) return res.writeHead(404).end();
      let content = await readFile(file);
      if (path === "/" || path === "/index.html" || path.endsWith("/compat.html")) {
        content = content.toString().replace("<head>", '<head><meta name="office-model-relay" content="v1">');
      }
      res.writeHead(200, { "Content-Type": type }).end(content);
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(req.method === "GET" ? 404 : 502).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return server;
}

if (import.meta.main) {
  if (!process.argv[2]) throw new Error("用法：node scripts/serve.mjs <模型基址> [站点目录]");
  const server = process.argv[2] === "--personal" ? await servePersonalOffice(process.argv[3], 8000)
    : await serveOffice(process.argv[2], process.argv[3], 8000);
  const base = "http://127.0.0.1:" + server.address().port;
  console.log("在", base, "打开编辑器，AI 服务地址填写", base + "/v1");
}
