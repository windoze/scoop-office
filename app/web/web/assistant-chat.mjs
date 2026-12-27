// The browser and the optional loopback proxy share address normalization.
// Wire encoding, streaming and tool replay belong to scoop.llm.client.
export const routes = new Map([
  ["openai-chat", "/chat/completions"],
  ["openai-responses", "/responses"],
  ["anthropic-messages", "/messages"],
]);

// A loopback launcher can relay the two official APIs. It never takes a
// destination from an HTTP header, request body, query string or user path.
export const official = new Map([
  ["openai-chat", ["openai", "https://api.openai.com/v1"]],
  ["openai-responses", ["openai", "https://api.openai.com/v1"]],
  ["anthropic-messages", ["anthropic", "https://api.anthropic.com/v1"]],
]);

export function viaLauncher(config, origin) {
  if (!origin) return config;
  const [host, base] = official.get(config.protocol);
  const suffix = routes.get(config.protocol);
  if (config.endpoint !== base + suffix) return config;
  return { ...config, endpoint:origin + "/api/model/" + host + "/v1" + suffix };
}

export class ChatError extends Error {}

export function connection(endpoint, model, key, protocol = "openai-chat") {
  let url;
  try { url = new URL(endpoint.trim()); }
  catch { throw new ChatError("请输入完整的模型服务地址。"); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash || url.search)
    throw new ChatError("请使用不含凭据、查询参数或片段的 HTTP 或 HTTPS 地址。");
  if (!model.trim()) throw new ChatError("请填写模型名称。");
  if (!routes.has(protocol)) throw new ChatError("请选择支持的模型协议。");
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|responses|messages)$/, "");
  if (url.pathname === "/") url.pathname = "/v1";
  url.pathname += routes.get(protocol);
  return { endpoint: url.href, model: model.trim(), key: key.trim(), protocol };
}

export async function converse(config, start, { signal, beforeStep, append, invoke }) {
  signal.throwIfAborted();
  const worker = new Worker(new URL("./assistant-worker.mjs", import.meta.url),
    { type:"module", name:"office-assistant" });
  const failure = () => new ChatError(new URL(config.endpoint).origin === location.origin
    ? "模型请求失败，请检查协议、模型名、密钥和代理服务。"
    : "模型请求失败，请检查地址、协议和密钥。若服务不允许跨域，请通过本机启动器使用同源代理。");
  let abort, answer = "", step = -1, first = true;
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once:true });
      worker.onerror = () => reject(failure());
      worker.onmessage = async ({ data:{ kind, value } }) => {
        try {
          signal.throwIfAborted();
          switch (kind) {
            case 0:
              first = true;
              step++;
              await beforeStep();
              break;
            case 1:
              if (first && !value.trim()) break;
              answer += (first && answer ? "\n" : "") + value;
              first = false;
              append(value, step);
              break;
            case 2: {
              const result = await invoke(JSON.parse(value));
              signal.throwIfAborted();
              worker.postMessage(result);
              break;
            }
            case 3: resolve(answer); break;
            default: reject(/^\d{3}$/.test(value) ? new ChatError("模型请求失败（HTTP " + value + "），请检查服务、模型和密钥。") : failure());
          }
        } catch (error) { reject(error); }
      };
      worker.postMessage({ config, start });
    });
  } finally {
    signal.removeEventListener("abort", abort);
    worker.terminate();
  }
}
