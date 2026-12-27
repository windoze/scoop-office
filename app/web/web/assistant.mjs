import { ChatError, connection, converse, viaLauncher } from "./assistant-chat.mjs";

const $ = id => document.getElementById(id);

function explain(error) {
  return error instanceof ChatError ? error.message : "暂时无法完成协作，请检查文档状态或重试。";
}
function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

// Keep preferences tied to this installation, across document URLs and releases.
const storageKey = "scoop-office.model.v1:" + location.pathname.replace(/\/index\.html$/, "/");
function settings(address, model, key, protocol) {
  return { ...connection(address, model, key, protocol), address:address.trim() };
}
function restoreSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && ["address", "model", "key", "protocol"].every(k => typeof saved[k] === "string"))
      return settings(saved.address, saved.model, saved.key, saved.protocol);
  } catch { /* Storage can be blocked, corrupt or from an older build. */ }
}
function saveSettings(config) {
  try {
    if (config) {
      const { address, model, key, protocol } = config;
      localStorage.setItem(storageKey, JSON.stringify({ address, model, key, protocol }));
    } else localStorage.removeItem(storageKey);
    return true;
  } catch { return false; }
}

export function createAssistant({ call, apply, editor, focus, onOpen, viewVersion, handoff, refreshActivity, refreshGeometry }) {
  const panel = $("assistant"), input = $("ai-input"), log = $("ai-history");
  const form = $("ai-config"), scroll = $("ai-scroll");
  const address = $("ai-endpoint"), model = $("ai-model"), secret = $("ai-key");
  const protocols = form.elements.namedItem("protocol");
  const notice = text => { $("ai-notice").textContent = text; };
  let turn, config = restoreSettings(), epoch = 0;
  const launcher = location.hostname === "127.0.0.1" &&
    document.querySelector('meta[name="office-model-relay"]')?.content === "v1" ? location.origin : null;

  // All document access is an explicit model tool call. The page never
  // assembles a prompt out of the selection, the DOM or a cached document.
  async function author(action, data = {}, live = () => true) {
    const documentEpoch = epoch;
    const always = ["stop", "finish", "forget"].includes(action);
    const result = await call("collaboration", "writer_" + action, [],
      JSON.stringify({ ...data, time:new Date().toISOString() }), () => {
        const context = editor();
        return live() && (always || context.active && !context.reading && !context.busy && !context.composing);
      });
    const answer = JSON.parse(result.source);
    if (answer.code === "Busy") throw new ChatError("请完成输入或文件操作再继续。");
    if (documentEpoch === epoch && (data.name === "doc_read" || action === "forget")) refreshGeometry();
    if (answer.assignment_changed && documentEpoch === epoch) await refreshActivity();
    if (answer.applied && documentEpoch === epoch) {
      apply(result);
      const item = element("div", "", "ai-receipt");
      item.append(element("strong", answer.committed ? "已提交 " + answer.head : "已写入工作稿"),
        element("span", data.args.summary));
      const history = element("button", answer.committed ? "查看版本" : "查看工作稿");
      history.type = "button";
      history.onclick = () => viewVersion(answer.committed ? answer.head : "");
      item.append(history);
      append(item);
    }
    return answer;
  }

  async function assign(action) {
    const owner = epoch;
    try {
      const message = await handoff(action);
      if (owner === epoch && message) notice(message);
    } catch (error) { if (owner === epoch) notice(error.message); }
  }
  $("ai-hold").onclick = () => assign("take");
  $("ai-return").onclick = () => assign("return");

  function append(node) {
    $("ai-author-empty").hidden = true;
    log.append(node);
    scroll.scrollTop = scroll.scrollHeight;
    return node;
  }

  function update() {
    const { selected, busy, composing, reading, division, taken } = editor();
    panel.inert = busy || composing || reading;
    $("ai-open").disabled = panel.inert;
    $("ai-stop").hidden = !turn;
    $("ai-stop-all").hidden = !turn || !panel.hidden;
    $("ai-send").hidden = !!turn;
    $("ai-send").disabled = !input.value.trim();
    $("ai-settings").disabled = !!turn;
    $("ai-title").textContent = form.hidden ? "写作助手" : "模型设置";
    $("ai-subtitle").textContent = form.hidden ? config?.model || "未配置模型" : "当前文档";
    $("ai-settings").textContent = form.hidden ? "设置" : "返回";
    $("ai-settings").setAttribute("aria-expanded", String(!form.hidden));
    $("ai-destination").textContent = config
      ? "按需读稿 · 修改会署名，可撤销 · " + new URL(config.endpoint).host
      : "配置模型后可发送消息";
    const selection = selected?.replace(/\s+/g, " ").trim() || "";
    $("ai-author-scope").textContent = selection
      ? "已选「" + selection.slice(0, 30) + (selection.length > 30 ? "…" : "") + "」"
      : "协作编辑 · 当前文档";
    $("ai-return").disabled = !taken;
    $("ai-taken").hidden = !division;
    $("ai-taken").textContent = division;
    $("ai-author-empty").hidden = !!log.childElementCount;
    for (const button of $("ai-author-empty").querySelectorAll("button")) button.disabled = !!input.value;
  }
  function show(visible) {
    if (visible) onOpen?.();
    if (!visible) closeSettings();
    panel.hidden = !visible;
    $("ai-open").setAttribute("aria-expanded", String(visible));
    update();
    if (visible) (form.hidden ? input : address).focus({ preventScroll:true });
    else focus();
  }
  $("ai-open").onclick = () => show(panel.hidden);
  // Keep the editor selection and floating button until click is delivered.
  $("ai-bind").onpointerdown = event => event.preventDefault();
  $("ai-bind").onclick = () => show(true);
  $("ai-close").onclick = () => show(false);
  for (const button of $("ai-author-empty").querySelectorAll("button")) button.onclick = () => {
    input.value = button.textContent;
    update();
    input.focus();
  };
  panel.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.isComposing) {
      event.stopPropagation();
      if (form.hidden) show(false);
      else backToChat();
    }
  });

  function forget() {
    log.replaceChildren();
    notice("");
    const owner = epoch;
    author("forget", {}, () => owner === epoch).catch(error => {
      if (owner === epoch) notice(explain(error));
    });
  }
  function retainedKey() {
    return config && address.value.trim() === config.address ? config.key : "";
  }
  function describeSettings() {
    $("ai-key-status").hidden = !retainedKey();
    $("ai-clear-key").hidden = !config?.key;
    $("ai-clear").hidden = !config;
    $("ai-reset-info").hidden = !log.childElementCount;
    $("ai-config-error").textContent = "";
    let route = launcher ? "本机代理地址为 " + launcher + "/v1" : "";
    try {
      const target = connection(address.value, "test", "", protocols.value || "openai-chat");
      const url = new URL(target.endpoint);
      route = launcher && (viaLauncher(target, launcher) !== target || url.origin === launcher)
        ? "通过本机同源代理连接。" : url.origin === location.origin
          ? "连接当前站点的模型服务。" : "浏览器直连，需要服务端允许跨域访问。";
      if (url.protocol === "http:") route += "HTTP 不会加密内容或密钥。";
    } catch { /* Partial addresses are validated on submit. */ }
    $("ai-route").textContent = route;
  }
  function configure() {
    form.reset();
    address.value = config?.address || "";
    model.value = config?.model || "";
    if (config) protocols.value = config.protocol;
    $("ai-chat").hidden = true;
    form.hidden = false;
    describeSettings();
    update();
    form.scrollTop = 0;
    address.focus({ preventScroll:true });
  }
  function closeSettings() {
    form.reset();
    form.hidden = true;
    $("ai-chat").hidden = false;
  }
  function backToChat() {
    closeSettings();
    update();
    input.focus({ preventScroll:true });
  }
  function applySettings(next) {
    if (config && (!next || ["address", "model", "key", "protocol"].some(k => config[k] !== next[k])))
      forget();
    config = next;
    const saved = saveSettings(config);
    notice(saved ? "" : config
      ? "无法保存到浏览器，更改仅在本页有效。"
      : "已清除本页设置，无法删除浏览器中保存的数据。");
    backToChat();
  }
  $("ai-settings").onclick = () => form.hidden ? configure() : backToChat();
  address.oninput = () => { secret.value = ""; };
  form.oninput = describeSettings;
  $("ai-clear").onclick = () => applySettings(undefined);
  $("ai-clear-key").onclick = () => {
    if (!config?.key) return;
    forget();
    config = { ...config, key:"" };
    secret.value = "";
    describeSettings();
    if (!saveSettings(config))
      $("ai-config-error").textContent = "已清除本页密钥，无法更新浏览器中保存的数据。";
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (turn || form.hidden) return;
    try {
      const key = secret.value.trim() || retainedKey();
      applySettings(settings(address.value, model.value, key, protocols.value));
    } catch (error) { $("ai-config-error").textContent = explain(error); }
  };

  input.oninput = update;
  input.onkeydown = event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      if (!turn && !$("ai-send").disabled) $("ai-compose").requestSubmit();
    }
  };

  async function send() {
    const question = input.value.trim();
    if (turn || !question || panel.inert || !editor().active) return;
    if (!config) { configure(); return; }
    const run = turn = { controller: new AbortController() };
    const { signal } = run.controller;
    const owner = epoch;
    const current = () => owner === epoch && turn === run;
    const live = () => current() && !signal.aborted && editor().active;
    let start, message, lastStep, applied = false;
    notice("正在准备…");
    update();
    try {
      start = await author("start", { input:question }, live);
      signal.throwIfAborted();
      if (!start.ok) throw new ChatError(start.message);
      append(element("p", question, "ai-question"));
      input.value = "";
      const text = await converse(viaLauncher(config, launcher), start, {
        signal,
        beforeStep() {
          signal.throwIfAborted();
          notice("正在思考…");
        },
        async invoke(tool) {
          const labels = { doc_read:"正在阅读文档…", doc_activity:"正在查看协作动态…",
            doc_edit:"正在编辑…", doc_layout:"正在检查版面…", doc_history:"正在查阅历史…" };
          notice(labels[tool.name] || "正在处理…");
          const reply = await author("call", { ...tool, turn:start.turn }, live);
          applied ||= !!reply.applied;
          return reply;
        },
        append(delta, step) {
          if (!live()) return;
          if (lastStep !== step) {
            lastStep = step;
            message = append(element("p", "", "ai-message"));
            notice("正在回复…");
          }
          const follow = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 60;
          message.append(delta);
          if (follow) scroll.scrollTop = scroll.scrollHeight;
        },
      });
      signal.throwIfAborted();
      await author("finish", { turn:start.turn, text }, current);
    } catch (error) {
      if (!current()) return;
      if (start?.ok) await author("stop", { turn:start.turn }, current).catch(() => {});
      if (current()) {
        append(element("p", signal.aborted ? "生成已停止。" : explain(error), "ai-note"));
        if (!applied && !signal.aborted && !input.value.trim() && !message) input.value = question;
      }
    } finally {
      if (current()) {
        turn = undefined;
        notice("");
        update();
      }
    }
  }
  $("ai-compose").onsubmit = event => { event.preventDefault(); send(); };
  $("ai-stop").onclick = $("ai-stop-all").onclick = () => turn?.controller.abort();
  function release(replaced = false) {
    turn?.controller.abort();
    if (replaced) {
      ++epoch;
      turn = undefined;
      notice("");
      log.replaceChildren();
      input.value = "";
    }
    if (!panel.hidden) show(false);
    else update();
  }
  function resume() {
    if (!editor().active) turn?.controller.abort();
    update();
  }
  update();
  return { update, release, resume, invite() { show(true); } };
}
