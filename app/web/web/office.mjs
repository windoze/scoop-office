const canvas = document.querySelector("canvas");
const status = document.querySelector("output");
let loading;
function report(error) {
  if (loading) {
    loading.fail(error.message);
    console.error(error);
    return;
  }
  status.hidden = false;
  status.querySelector("strong").textContent = "无法运行 Scoop Office";
  status.querySelector("small").textContent = error.message;
  status.querySelector("progress").hidden = true;
  const retry = status.querySelector("button");
  retry.hidden = false;
  retry.onclick = () => location.reload();
  console.error(error);
}

async function start() {
  const { loadAssets, loadingScreen } = await import("./loading.mjs");
  loading = loadingScreen(status);
  const [{ mountOffice }, assets] = await Promise.all([
    import("./office-editor.mjs"), loadAssets("office.web", loading.update),
  ]);
  const native = URL.createObjectURL(assets.get(new URL("./office.web/native.wasm", import.meta.url).href));
  const params = new URLSearchParams(location.search);
  let editor;
  editor = await mountOffice(canvas, {
    assets, locateFile: () => native,
    onTitle: title => { document.title = title || "Scoop Office"; },
    onError(error) {
      // Decoder failures already have a dismissible dialog in the canvas.
      if (editor?.state.information || error.name === "AbortError") return;
      if (error.name === "RangeError") window.alert(error.message);
      else {
        console.error(error);
        window.alert("无法完成操作，请检查文件和访问权限后重试。");
      }
    },
  }).finally(() => { URL.revokeObjectURL(native); assets.clear(); });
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
