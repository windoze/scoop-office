import { chooseDocument } from "./file-access.mjs";
import { icon } from "./icons.mjs";
const $ = name => document.getElementById(name);
const types = [
  ["text", "文档", "DOCX", "doc"],
  ["sheet", "工作簿", "XLSX", "表格"],
  ["slide", "演示文稿", "PPTX", "slide"]
];

export function createHome({ workspace, focus, reset, status, onOpen, notify, onVisibility, wordDrops, dropBlocked }) {
  const home = $("home");
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  const params = new URLSearchParams(location.search);
  let ready = false, loading = false, pending, filter = "all";
  for (const el of home.querySelectorAll(".modifier")) el.textContent = shortcut;

  function update() {
    for (const button of $("sessions").children) {
      const key = button.dataset.resume;
      const doc = workspace.info(key);
      button.querySelector("strong").textContent = doc.name;
      button.querySelector(".filetype").textContent = doc.format.toUpperCase();
      const badge = button.querySelector(".badge");
      badge.textContent = doc.dirty ? "未保存" : doc.sample ? "示例" : "已打开";
      badge.classList.toggle("modified", doc.dirty);
      button.hidden = filter !== "all" && key !== filter;
    }
  }
  function show(value) {
    if (loading || workspace.busy || $("prompt").open) return;
    home.hidden = !value;
    onVisibility?.();
    for (const el of document.querySelectorAll("body>header,body>main,body>footer,#ime")) {
      el.inert = value || !ready;
    }
    if (value) {
      document.title = "Scoop Office";
      update();
      home.focus({ preventScroll:true });
    } else {
      status();
      focus();
    }
  }
  async function perform(fn) {
    if (loading || workspace.busy) return;
    if (!ready) {
      pending = fn;
      $("waiting").hidden = false;
      return;
    }
    loading = true;
    home.setAttribute("aria-busy", "true");
    try {
      if (await fn() !== false) {
        loading = false;
        show(false);
      }
    } catch (error) { notify(error.message); }
    finally {
      loading = false;
      home.removeAttribute("aria-busy");
      $("waiting").hidden = true;
    }
  }

  for (const [key, label, ext, symbol] of types) {
    const card = document.createElement("button");
    card.className = key === "sheet" ? "sheet-card" : key;
    card.dataset.new = key;
    card.innerHTML = '<span class="card-icon"></span><strong></strong><span class="suffix"></span><span class="art"></span>';
    card.firstChild.append(icon("plus"));
    card.querySelector("strong").textContent = "新建" + label;
    card.querySelector(".suffix").textContent = ext;
    card.onclick = () => perform(() => reset(key));
    $("create").append(card);
    const row = document.createElement("button");
    row.className = key === "sheet" ? "sheet-card" : key;
    row.dataset.resume = key;
    row.innerHTML = '<span class="doc-symbol"></span><strong></strong><span class="badge"></span>' +
      '<span class="filetype"></span><span class="doc-kind"></span>';
    row.firstChild.append(icon(symbol));
    row.querySelector(".doc-kind").textContent = label;
    row.append(icon("arrow"));
    row.onclick = () => perform(() => workspace.show(key));
    $("sessions").append(row);
  }
  for (const button of $("filters").children) {
    button.onclick = () => {
      filter = button.dataset.filter;
      for (const b of $("filters").children) b.setAttribute("aria-pressed", b === button);
      update();
    };
  }
  $("go-home").onclick = () => show(true);
  const choose = () => chooseDocument($("source"), open, notify);
  $("choose").onclick = choose;
  $("drop").onclick = $("choose").onclick;
  $("help").onclick = () => $("keys").showModal();
  document.addEventListener("keydown", event => {
    if (event.isComposing || document.querySelector("dialog[open]")) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (mod && event.shiftKey && key === "h") {
      event.preventDefault();
      show(true);
      return;
    }
    if (home.hidden) return;
    if (mod && key === "o") { event.preventDefault(); $("choose").click(); }
    if (key === "escape" && ready) show(false);
    event.stopImmediatePropagation();
  }, true);
  function open(file, handle) {
    if (file) return perform(() => onOpen(file, handle));
  }
  installDrops({
    home, workspace, open, notify, wordDrops,
    blocked: () => loading || workspace.busy || dropBlocked() || !!document.querySelector("dialog[open]")
  });
  if (!["text","sheet","slide"].includes(params.get("app")) && !params.has("readonly")) {
    show(true);
  } else home.hidden = true;
  return {
    open, choose,
    get visible() { return !home.hidden; },
    ready() {
      ready = true;
      show(!home.hidden);
      if (pending) perform(pending);
    }
  };
}

// A file may advertise a text path as well. Do not fall back to inserting that
// path if the file is unsupported, the user declines replacement, or loading fails.
function installDrops({ home, workspace, open, notify, wordDrops, blocked }) {
  const panels = $("surface"), header = document.querySelector("body>header");
  const imageType = type => type === "image/png" || type === "image/jpeg" || type === "image/webp";
  function destination(x, y) {
    if (!home.hidden) return;
    if (workspace.current === "text") return wordDrops;
    if (workspace.canDropAt(x, y)) return workspace;
  }
  function clear() {
    home.classList.remove("dragging");
    header.classList.remove("drop-ready");
    panels.classList.remove("drop-ready");
    wordDrops.clear();
  }
  window.addEventListener("dragover", event => {
    event.preventDefault();
    const dt = event.dataTransfer;
    const files = dt.types.includes("Files");
    const items = files ? [...dt.items].filter(item => item.kind === "file") : [];
    const image = items.some(item => item.type.startsWith("image/"));
    const text = !files && (dt.types.includes("text/plain") || dt.types.includes("text/uri-list"));
    const available = !blocked() && items.length <= 1;
    const opening = available && files && !image;
    const target = available && (items.some(item => imageType(item.type)) || text)
      && destination(event.clientX, event.clientY);
    const inserting = !!target && (target !== wordDrops || wordDrops.hover(event.clientX, event.clientY));
    dt.dropEffect = opening || inserting ? "copy" : "none";
    home.classList.toggle("dragging", opening && !home.hidden);
    header.classList.toggle("drop-ready", opening && home.hidden);
    panels.classList.toggle("drop-ready", inserting && workspace.current !== "text");
    if (!inserting || workspace.current !== "text") wordDrops.clear();
  });
  window.addEventListener("dragleave", event => { if (!event.relatedTarget) clear(); });
  window.addEventListener("dragend", clear);
  window.addEventListener("blur", clear);
  window.addEventListener("drop", async event => {
    event.preventDefault();
    clear();
    if (blocked()) return;
    const { clientX: x, clientY: y, dataTransfer: dt } = event;
    const file = dt.files[0];
    try {
      if (file || dt.types.includes("Files")) {
        if (dt.files.length !== 1) return notify("请一次拖入一个文件");
        const image = /\.(png|jpe?g|webp)$/i.test(file.name) || imageType(file.type);
        if (!image) {
          if (file.type.startsWith("image/")) return notify("仅支持 PNG、JPEG 和 WebP 图片");
          const item = [...dt.items].find(it => it.kind === "file");
          let handle;
          try { handle = await item?.getAsFileSystemHandle?.(); } catch {}
          return open(file, handle);
        }
        if (!await destination(x, y)?.dropImage(file, x, y))
          notify("请将 PNG 或 JPEG 图片拖到可编辑的文档区域");
        return;
      }
      const text = dt.getData("text/plain") || dt.getData("text/uri-list")
        .split(/\r?\n/).find(line => line && !line.startsWith("#"));
      if (text && !text.includes("\0")) await destination(x, y)?.dropText(text.replace(/\r\n?/g, "\n"), x, y);
    } catch (error) { notify(error.message || "无法拖入此内容"); }
  });
}

export async function exportFile(name, blob, notify) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  notify("已请求下载 " + name);
  return true;
}
