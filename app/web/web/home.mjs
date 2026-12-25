import { icon } from "./icons.mjs";
const $ = name => document.getElementById(name);
const types = [
  ["text", "文档", "DOCX", "doc"],
  ["sheet", "工作簿", "XLSX", "表格"],
  ["slide", "演示文稿", "PPTX", "slide"]
];

export function createHome({ workspace, focus, reset, status, onOpen, notify, history }) {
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
  $("choose").onclick = () => $("source").click();
  $("drop").onclick = $("choose").onclick;
  $("help").onclick = () => $("keys").showModal();
  document.addEventListener("keydown", event => {
    if (event.isComposing || $("keys").open || $("prompt").open) return;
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
  window.addEventListener("dragover", e => {
    e.preventDefault();
    home.classList.add("dragging");
  });
  window.addEventListener("dragleave", e => { if (!e.relatedTarget) home.classList.remove("dragging"); });
  function open(file) {
    if (file) return perform(() => onOpen(file));
  }
  window.addEventListener("drop", event => {
    event.preventDefault();
    home.classList.remove("dragging");
    open(event.dataTransfer.files[0]);
  });
  if (!["text","sheet","slide"].includes(params.get("app")) && !params.has("readonly")) {
    show(true);
  } else home.hidden = true;
  return {
    open,
    get visible() { return !home.hidden; },
    ready() {
      ready = true;
      show(!home.hidden);
      if (pending) perform(pending);
      window.officeHost?.ready((action, file) => {
        if (action === "file") open(new File([file.bytes], file.name));
        if (action === "home") show(true);
        if ((action === "undo" || action === "redo") && home.hidden) history(action === "redo");
        if (action === "open") $("source").click();
        if (action === "save" && home.hidden) {
          document.activeElement.blur();
          $("download").click();
        }
      });
    }
  };
}

export async function exportFile(name, blob, notify) {
  if (window.officeHost) {
    const saved = await window.officeHost.save(name, new Uint8Array(await blob.arrayBuffer()));
    if (!saved) return false;
    notify("已保存 " + saved);
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    notify("已请求下载 " + name);
  }
  return true;
}
