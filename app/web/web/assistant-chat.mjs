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

export function connection(endpoint, model, key, protocol = "openai-chat", auth = "") {
  // URL repairs malformed addresses and hides empty userinfo, '?' and '#'.
  // Check the submitted text before using the browser's parsed components.
  const raw = endpoint.trim();
  const authority = raw.match(/^https?:\/\/([^/?#]+)/i)?.[1];
  if (!authority || authority.includes("@") || /[\x00-\x20\x7f\\?#]|%(?![\da-f]{2})/i.test(raw))
    throw new ChatError("请使用不含凭据、查询参数或片段的 HTTP 或 HTTPS 地址。");
  let url;
  try { url = new URL(raw); }
  catch { throw new ChatError("请输入完整的模型服务地址。"); }
  const host = authority.replace(/:\d*$/, "");
  if (url.port === "0" || (/^\d+(\.\d+){3}$/.test(url.hostname) && host !== url.hostname))
    throw new ChatError("请输入完整的模型服务地址。");
  if (!model.trim()) throw new ChatError("请填写模型名称。");
  if (!routes.has(protocol)) throw new ChatError("请选择支持的模型协议。");
  if (!auth) auth = protocol === "anthropic-messages" ? "x-api-key" : "bearer";
  if (!["x-api-key", "bearer"].includes(auth)) throw new ChatError("请选择支持的认证方式。");
  const gateway = protocol === "anthropic-messages" && auth === "bearer";
  const path = url.pathname.replace(/\/+$/, "");
  // Preserve explicit unversioned routes such as https://host/messages.
  let base = path.replace(/\/(chat\/completions|responses|messages)$/, "").replace(/\/+$/, "");
  if (!path || (gateway && !path.endsWith("/messages") && !base.endsWith("/v1"))) base += "/v1";
  url.pathname = base + routes.get(protocol);
  return { endpoint: url.href, model: model.trim(), key: key.trim(), protocol, auth };
}

export function converse(config, start, hooks) {
  return request({ config, start }, hooks);
}

// The probe worker has no document context and no callback for executing tools.
export function testConnection(config, signal) {
  return request({ config, testConnection:true }, { signal });
}

function serviceError(status) {
  const reason = {
    400:"请检查模型名称和协议", 401:"请检查密钥和认证方式", 402:"请检查账户余额",
    403:"请检查模型访问权限", 404:"请检查服务地址和模型名称",
    422:"请检查模型名称和协议", 429:"请求受限，请稍后重试",
  }[status];
  return new ChatError("HTTP " + status + " · " + (reason || "模型服务请求失败"));
}

async function request(input, { signal, beforeStep, append, invoke }) {
  const { config } = input;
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
          if (input.testConnection && kind !== 3 && kind !== 4) throw failure();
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
            default:
              if (value === "incomplete") reject(new ChatError("未收到完整的文本回复，请检查模型。"));
              else if (value === "timeout") reject(new ChatError("模型回复超时，请重试。"));
              else reject(/^\d{3}$/.test(value) ? serviceError(value) : failure());
          }
        } catch (error) { reject(error); }
      };
      worker.postMessage(input);
    });
  } finally {
    signal.removeEventListener("abort", abort);
    worker.terminate();
  }
}
