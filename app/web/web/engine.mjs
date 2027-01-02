// The same entry point runs in the module worker and in the release smoke test.
import mount from "./engine.web/app.mjs";

const commands = ["state", "open", "export", "render", "hit", "move", "type", "erase",
  "command", "find", "size", "image", "formula", "example", "new", "load", "save", "formulaSource", "editFormula",
  "paginate", "geometry", "place", "anchor", "restore", "panelOpen", "panelSave", "prepareView", "ink", "family", "sheetCalc", "author", "diagnose", "pdf", "collaboration", "panelHistory", "drop", "color", "promptValue", "headings", "goHeading", "inspect", "compare", "attach", "extract"];
const encoder = new TextEncoder();

export async function startEngine(progress = () => {}) {
  const port = { decoder: new TextDecoder(), progress };
  globalThis.wordLitePort = port;
  const app = await mount();
  if (!port.dispatch || !app?.close) throw new Error("Scoop Office 引擎启动失败");

  function run({ kind, args = [], text = "", data = "" }) {
    const op = commands.indexOf(kind);
    if (op < 0 || !port.dispatch) throw new Error("未知操作或编辑器已关闭");
    const output = { selected: "", boxes: [] };
    port.input = { args, data: typeof data === "string" ? encoder.encode(data) : data };
    port.output = output;
    port.text = encoder.encode(text);
    try {
      port.dispatch(op);
      if (!port.dispatch) throw new Error("排版引擎已停止");
      if ("error" in output) throw new Error(output.error || "无法执行此操作");
      if ("tracking" in output) {
        output.canUndo = !!(output.tracking & 2);
        output.canRedo = !!(output.tracking & 4);
        output.superscript = !!(output.tracking & 8);
        output.subscript = !!(output.tracking & 16);
        output.showAllMarks = !!(output.tracking & 32);
        output.tracking = !!(output.tracking & 1);
      }
      return output;
    } finally {
      port.input = port.output = port.text = null;
    }
  }
  return { run, close: app.close, done: app.done };
}
