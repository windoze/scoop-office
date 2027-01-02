// The UI ports have synchronous read, edit and undo semantics. Mount once.
// No document, byte view or arbitrary callback escapes through the bridge.
import mount from "./panels.web/app.mjs";

const port = { decoder: new TextDecoder() };
const encoder = new TextEncoder();
globalThis.officePanelPort = port;
async function startPanels() {
  const root = globalThis.document?.getElementById("loading");
  if (!root) return mount();
  const { loadAssets, loadingScreen } = await import("./loading.mjs");
  const progress = loadingScreen(root, "正在下载表格和演示引擎");
  try {
    const assets = await loadAssets("panels.web", progress.update);
    const native = URL.createObjectURL(assets.get(new URL("./panels.web/native.wasm", import.meta.url).href));
    try {
      return await mount({ assets, locateFile: () => native });
    } finally {
      URL.revokeObjectURL(native);
      assets.clear();
    }
  } catch (error) {
    progress.fail(error.message);
    throw error;
  }
}
const app = await startPanels();
if (!port.dispatch || !app?.close) throw new Error("表格和演示编辑引擎启动失败");
globalThis.addEventListener?.("pagehide", event => {
  if (!event.persisted) app.close();
});

export function panelEdit(kind, data) {
  const op = kind === "sheet" ? 0 : kind === "presentation" ? 1 : -1;
  if (op < 0 || !port.dispatch || port.input) throw new Error("无法执行此编辑操作");
  const input = encoder.encode(JSON.stringify(data));
  if (input.length > 134217728) throw new Error("编辑内容过大");
  port.input = input;
  try {
    port.dispatch(op);
    if (!port.dispatch || port.error || !port.output) throw new Error(port.output || "编辑失败");
    return JSON.parse(port.output);
  } finally {
    port.input = port.output = null;
  }
}
