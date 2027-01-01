import { mountOffice } from "./office-editor.mjs";

const canvas = document.querySelector("canvas");
const status = document.querySelector("output");
function report(error) {
  status.hidden = false;
  status.textContent = "无法运行 Scoop Office。\n" + error.message;
  console.error(error);
}

async function start() {
  const params = new URLSearchParams(location.search);
  const editor = await mountOffice(canvas, {
    onTitle: title => { document.title = title || "Scoop Office"; },
    onError: error => console.error(error),
  });
  const kind = { text: "word", sheet: "sheet", slide: "slides" }[params.get("app")];
  if (kind) editor.switchTo(kind);
  if (params.get("readonly") === "1") editor.setReadOnly(true);
  status.hidden = true;
  canvas.focus({ preventScroll:true });
  window.addEventListener("pagehide", event => {
    if (!event.persisted) editor.destroy();
  });
  window.addEventListener("beforeunload", event => {
    if (editor.state.unsaved) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  const code = await editor.done;
  if (code) throw new Error("编辑器已停止 (" + code + ")");
  status.textContent = "文档已关闭";
  status.hidden = false;
}
start().catch(report);
