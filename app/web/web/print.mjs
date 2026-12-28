import { exportFile } from "./home.mjs";

const $ = id => document.getElementById(id);

// A PDF is an export of the current snapshot, not a new document save
// point. Never ask the browser to print the editor's partially painted DOM.
export function createPrinter({ workspace, notify, enabled }) {
  const dialog = $("print-preview"), hint = $("print-hint"), button = $("print-now");
  const open = $("print-open"), download = $("print-download"), host = $("print-host");
  let pending = false, previous, url;
  $("files").addEventListener("pointerdown", () => { previous = document.activeElement; });
  $("print-close").onclick = closePreview;
  dialog.oncancel = event => {
    event.preventDefault();
    closePreview();
  };
  dialog.onkeydown = event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
      event.preventDefault();
      button.click();
    }
  };
  // A queued "close" event could tear down the next preview if the user
  // immediately reopens it. Restore focus as part of the same interaction.
  function closePreview() {
    dialog.close();
    host.replaceChildren();
    button.disabled = true;
    button.onclick = null;
    download.hidden = open.hidden = true;
    download.removeAttribute("href");
    open.removeAttribute("href");
    if (url) {
      const file = url;
      setTimeout(() => URL.revokeObjectURL(file), 60000);
      url = undefined;
    }
    previous?.focus({ preventScroll: true });
    previous = undefined;
  }

  function preview(blob, name) {
    url = URL.createObjectURL(blob);
    download.href = open.href = url;
    download.download = name;
    download.hidden = open.hidden = false;
    const fallback = () => {
      button.disabled = true;
      hint.textContent = "当前浏览器无法直接打印，请在新窗口打开或下载 PDF 后打印。";
    };
    if (navigator.pdfViewerEnabled === false) return fallback();
    const frame = document.createElement("iframe");
    frame.title = "PDF 打印预览";
    frame.src = url;
    frame.onerror = () => { if (frame.isConnected) fallback(); };
    frame.onload = () => {
      if (!frame.isConnected) return;
      button.disabled = false;
      hint.textContent = "如预览空白或打印窗口未打开，请下载 PDF 后打印。";
    };
    button.onclick = () => {
      try { frame.contentWindow.print(); }
      catch { fallback(); }
    };
    hint.textContent = "正在载入预览…";
    host.replaceChildren(frame);
  }

  return async function printDocument(print) {
    if (!enabled() || workspace.busy || pending || dialog.open) return;
    pending = true;
    const name = ($("name").value.trim() || "未命名") + ".pdf";
    if (!$("fileMenu").contains(document.activeElement) && document.activeElement !== document.body)
      previous = document.activeElement;
    if (print) {
      $("print-name").textContent = name;
      hint.textContent = "正在生成 PDF…";
      dialog.showModal();
    } else {
      previous?.focus({ preventScroll: true });
      previous = undefined;
      notify("正在生成 PDF…");
    }
    try {
      const { bytes } = await workspace.pdf();
      if (!bytes?.length) throw new Error("Empty PDF");
      const blob = new Blob([bytes], { type: "application/pdf" });
      if (!print) await exportFile(name, blob, notify);
      else if (dialog.open) preview(blob, name);
    } catch {
      const text = "PDF 生成失败，请检查文档内容和页面尺寸后重试。";
      if (print && dialog.open) hint.textContent = text;
      else notify(text);
    } finally { pending = false; }
  };
}
