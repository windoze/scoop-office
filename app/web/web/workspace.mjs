import { exportFile } from "./home.mjs";
import { mountSheet, sheetExample } from "./sheet.mjs";
import { mountSlides, slideExample } from "./slides.mjs";

const $ = name => document.getElementById(name);
const families = {
  text: { formats: ["docx", "doc", "odt", "wps"], label: "文档" },
  sheet: { formats: ["xlsx", "xls", "ods", "et"], label: "工作簿", mount: mountSheet, example: sheetExample, title: "河岸街区 · 建设清单" },
  slide: { formats: ["pptx", "ppt", "odp", "dps"], label: "演示文稿", mount: mountSlides, example: slideExample, title: "河岸街区 · 提案" }
};
const templates = new Map([["wpt", "wps"], ["ett", "et"], ["dpt", "dps"]]);
export const documentFormat = ext => templates.get(ext) ?? ext;
export const documentName = (file, ext) =>
  file.name.slice(0, file.name.lastIndexOf(".")) + (templates.has(ext) ? " - 副本" : "");
export const familyOf = ext => Object.keys(families).find(k => families[k].formats.includes(documentFormat(ext)));

export function createWorkspace({ notify, call, status, focus, reading, wordChanged, wordHistory, onSwitch }) {
  const host = $("surface"), toolbar = $("panel-tools");
  const documents = { text: { name: $("name").value, sample: true } };
  let current = "text", view, busy = false;
  const dirty = k => k === "text" ? wordChanged() : documents[k]?.point !== documents[k]?.savedPoint;
  function refresh() {
    const doc = documents[current];
    if (current !== "text") {
      $("panel-undo").disabled = reading() || !doc.undo.length;
      $("panel-redo").disabled = reading() || !doc.redo.length;
      status();
    }
  }
  function redraw() {
    view?.destroy?.();
    view = undefined;
    host.replaceChildren();
    toolbar.replaceChildren();
    if (current === "text") return;
    const doc = documents[current];
    const change = (apply, undo) => {
      if (reading() || busy || doc !== documents[current]) return;
      apply();
      const before = doc.point;
      doc.point = Symbol();
      doc.undo.push({ apply, undo, before, after:doc.point });
      if (doc.undo.length > 80) doc.undo.shift();
      doc.redo.length = 0;
      doc.sample = false;
      view?.refresh();
      refresh();
    };
    view = families[current].mount({ host, toolbar, model: doc.model, media: doc.media, reading: reading(), change, notify });
    refresh();
  }
  function history(redo) {
    if (reading() || busy) return;
    if (current === "text") return wordHistory(redo);
    const doc = documents[current];
    const from = redo ? doc.redo : doc.undo, to = redo ? doc.undo : doc.redo;
    const item = from.pop();
    if (!item) return;
    if (redo) item.apply();
    else item.undo();
    to.push(item);
    doc.point = redo ? item.after : item.before;
    view.refresh();
    refresh();
  }
  function show(k, replacement) {
    if (busy && !replacement) return;
    documents[current].name = $("name").value;
    if (replacement) documents[k] = replacement;
    if (!documents[k]) documents[k] = example(k, false);
    current = k;
    document.body.dataset.family = k;
    const doc = documents[k];
    $("name").value = doc.name;
    $("formats").replaceChildren(...families[k].formats.map(ext => new Option(ext.toUpperCase(), ext)));
    $("formats").value = doc.format || families[k].formats[0];
    $("file-new").lastChild.textContent = "新建" + families[k].label;
    $("file-export").lastChild.textContent = "下载 " + $("formats").value.toUpperCase();
    for (const button of $("switches").children) button.setAttribute("aria-pressed", k === button.dataset.app);
    $("fileMenu").hidden = true;
    $("find").hidden = true;
    redraw();
    status();
    onSwitch(k);
    if (k === "text") focus();
  }
  function example(k, blank) {
    return { name: blank ? "未命名" + families[k].label : families[k].title,
      sample: !blank, model: families[k].example(blank), undo: [], redo: [] };
  }
  const canReplace = k => !dirty(k) || confirm("当前" + families[k].label + "的更改尚未保存，继续打开会丢失更改。继续吗？");
  async function open(k, file, ext) {
    if (busy || !canReplace(k)) return false;
    busy = true;
    status();
    try {
      const value = await call("panelOpen", ext, [], new Uint8Array(await file.arrayBuffer()));
      const model = JSON.parse(value.source);
      show(k, { name: documentName(file, ext), format: documentFormat(ext), model, media: value.media, undo: [], redo: [] });
    } catch (error) { notify("无法打开文件。" + error.message); return false; }
    finally { busy = false; status(); }
  }
  async function download() {
    if (busy) return;
    const doc = documents[current], ext = $("formats").value, point = doc.point;
    busy = true;
    status();
    try {
      const { bytes } = await call("panelSave", ext, [], JSON.stringify(doc.model));
      if (!bytes?.length) throw new Error("没有可下载的内容");
      const name = ($("name").value.trim() || "Scoop Office") + "." + ext;
      const saved = await exportFile(name, new Blob([bytes], { type:"application/octet-stream" }), notify);
      if (saved) doc.savedPoint = point;
    } catch (error) { notify("保存失败。" + error.message); }
    finally { busy = false; status(); }
  }
  $("formats").onchange = () => {
    documents[current].format = $("formats").value;
    $("file-export").lastChild.textContent = "下载 " + $("formats").value.toUpperCase();
  };
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  $("panel-undo").title = mac ? "撤销 (⌘Z)" : "撤销 (Ctrl+Z)";
  $("panel-redo").title = mac ? "重做 (⇧⌘Z)" : "重做 (Ctrl+Y)";
  $("panel-undo").onclick = () => history(false);
  $("panel-redo").onclick = () => history(true);
  for (const button of $("switches").children) button.onclick = () => {
    if (current !== button.dataset.app && !busy) show(button.dataset.app);
  };
  document.addEventListener("keydown", event => {
    if (current === "text" || event.isComposing || !(event.metaKey || event.ctrlKey)) return;
    if (["INPUT", "TEXTAREA"].includes(event.target.tagName) || event.target.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    history(key === "y" || event.shiftKey);
  });
  return {
    get current() { return current; }, get busy() { return busy; },
    dirty: () => dirty(current), anyDirty: () => Object.keys(documents).some(dirty),
    open, show, download, redraw, history,
    setSample(value) { documents.text.sample = value; },
    info(k) {
      const doc = documents[k];
      return { name: k === current ? $("name").value || "未命名" : (doc?.name || families[k].title),
        format: doc?.format || families[k].formats[0], dirty:dirty(k), sample:doc?.sample ?? true };
    },
    reset(blank, k = current) {
      if (busy || !canReplace(k)) return false;
      show(k, example(k, blank));
    }
  };
}
