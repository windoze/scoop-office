import { commandHint } from "./shortcuts.mjs";
import { fileTarget, destination, deliver } from "./file-access.mjs";
import { workbookConnections } from "./workbook-sources.mjs";
import { workbookLocalMillis } from "./calculate.mjs";
import { SlideSources } from "./presentation.mjs";
import { exportFile } from "./home.mjs";
import { mountSheet, sheetExample } from "./sheet.mjs";
import { mountSlides, slideExample, slideSummary } from "./slides.mjs";

const $ = name => document.getElementById(name);
const families = {
  text: { formats: ["docx", "doc", "odt", "wps", "wordlite"], label: "文档" },
  sheet: { formats: ["xlsx", "xls", "ods", "et", "sheetlite"], native: "sheetlite", label: "工作簿", mount: mountSheet, example: sheetExample, title: "河岸街区 · 建设清单" },
  slide: { formats: ["pptx", "ppt", "odp", "dps", "slidelite"], native: "slidelite", label: "演示文稿", mount: mountSlides, example: slideExample, title: "河岸街区 · 提案" }
};
const templates = new Map([["wpt", "wps"], ["ett", "et"], ["dpt", "dps"]]);
export const documentFormat = ext => templates.get(ext) ?? ext;
export const documentName = (file, ext) =>
  file.name.slice(0, file.name.lastIndexOf(".")) + (templates.has(ext) ? " - 副本" : "");
export const familyOf = ext => Object.keys(families).find(k => families[k].formats.includes(documentFormat(ext)));

export function createWorkspace({ notify, ask, call, status, focus, reading, wordChanged, wordHistory, onRevision, onSwitch }) {
  const host = $("surface"), toolbar = $("panel-tools");
  const documents = { text: { name: $("name").value, sample: true } };
  let current = "text", view, busy = false;
  const dirty = k => {
    if (k === "text") return wordChanged();
    const doc = documents[k];
    if (!doc) return false;
    if (doc.format === families[k].native && doc.meta !== doc.savedMeta) return true;
    return k === "slide" ? !!doc.sources?.dirty || doc.basis !== doc.savedBasis : doc.point !== doc.savedPoint;
  };
  const position = doc => {
    if (doc !== documents[current]) return doc.position || { page: doc.model.active || 0 };
    if (doc.family === "sheet") return { page: doc.model.active, ...view?.position() };
    return { page: view?.position() ?? 0 };
  };
  const sheetStamp = doc => ({
    sheetSession: doc.sheetSession ??= crypto.randomUUID(),
    sheetRevision: doc.revision ?? 0,
    localMillis: doc.localMillis ??= workbookLocalMillis(),
  });
  const content = doc => ({
    ...doc.model, basis: doc.basis, position: position(doc),
    ...(doc.family === "sheet" ? sheetStamp(doc) : {}),
  });
  // The worker serializes all commands in issue order. Capture the model here,
  // before another edit (or a switch to a different file) can change it.
  function publish(doc, action, args) {
    const body = JSON.stringify({ ...args, format: families[doc.family].native });
    call("panelHistory", action, [], body).catch(error => {
      doc.historyError = error;
      if (doc === documents[current]) notify("无法记录版本。" + error.message);
    });
  }
  function record(doc, actor, summary) {
    doc.meta = Symbol();
    publish(doc, "record", { actor, summary, model: content(doc), position: position(doc) });
    if (doc === documents[current]) onRevision();
  }
  function capture(doc) {
    return { model: doc.model, media: doc.media, basis: doc.basis, sources: doc.sources,
      position: position(doc), point: doc.point };
  }
  function swap(doc, target) {
    doc.sources?.revoke();
    doc.workbook?.close();
    delete doc.workbook;
    Object.assign(doc, target);
    bump(doc, { structure: true });
    redraw();
  }
  async function historyCommand(action, data, allowed) {
    const doc = documents[current], format = families[current].native;
    const writer = action.startsWith("writer_");
    const args = JSON.parse(data);
    const mutating = writer ? action === "writer_call" && args.name === "doc_edit" :
      !["state", "show", "cue"].includes(action);
    if (writer && !allowed()) throw Error("当前文档已切换");
    if (writer) args.position = { ...position(doc),
      ...(current === "slide" ? {column:view?.shapeNumber?.() ?? 0} : {}) };
    const viewport = host.querySelector(".grid-view, .slide-workspace");
    const scroll = viewport && [viewport.scrollLeft,viewport.scrollTop];
    if (writer && mutating && view?.drafting)
      return {source:JSON.stringify({ok:false,message:"用户正在输入，请在其完成后重新读取。"})};
    if (mutating && (busy || reading() || view?.playing || !allowed())) throw Error("当前无法修改工作稿");
    if (mutating) { busy = true; status(); }
    try {
      const response = await call("panelHistory", action, [], JSON.stringify({ ...args, format }),
        () => !doc.historyError && doc === documents[current]);
      if (doc.historyError) throw doc.historyError;
      const result = JSON.parse(response.source);
      if (doc !== documents[current] || result.code === "Busy") throw Error("当前文档已切换");
      if (result.model && !mutating) {
        return { source: JSON.stringify(result.state), previewModel: result.model, media: response.media };
      }
      if (result.model) {
        const previous = capture(doc);
        const { savedPosition, ...model } = result.model;
        const next = { model, position: savedPosition, media: response.media, sources: undefined,
          basis: writer ? result.basis : Number(args.value.slice(1)), point: Symbol() };
        if (writer) {
          if (current === "sheet") model.active = doc.model.active;
          else {
            const uid = doc.model.slides[previous.position.page]?.uid;
            const page = model.slides.findIndex(slide => slide.uid === uid);
            next.position = { page: page < 0 ? Math.max(0, Math.min(previous.position.page, model.slides.length - 1)) : page };
          }
        }
        swap(doc, next);
        next.sources = doc.sources;
        doc.undo.push({ restore: true, scope: { structure: true }, before: previous.point,
          after: next.point, previous, next, revisionLabel:writer ? result.state.message : "恢复版本" });
        if (doc.undo.length > 80) doc.undo.shift();
        doc.redo.length = 0;
        doc.sample = false;
        if (!writer) result.state.message = "已恢复为新编辑，可撤销";
        else {
          if (scroll) host.querySelector(".grid-view, .slide-workspace")?.scrollTo(...scroll);
          onRevision();
        }
        response.source = JSON.stringify(result.state);
        refresh();
      }
      if (mutating && (result.state || result).ok) doc.meta = Symbol();
      return response;
    } finally {
      if (mutating) { busy = false; status(); }
    }
  }
  // A separate renderer keeps selection, editing state and ports untouched.
  // Never recalculate volatile cells or offer mutations in a pinned revision.
  function preview(host, { previewModel, media }) {
    const { savedPosition, ...model } = previewModel;
    const pane = families[current].mount({
      host, toolbar: document.createElement("div"), model, media, historical: true,
      reading: true, change: () => {}, notify,
    });
    if (savedPosition) pane.goTo(current === "sheet" ? savedPosition : savedPosition.page);
    return () => { pane.destroy?.(); host.replaceChildren(); };
  }
  function canDropAt(x, y) {
    return current !== "text" && !reading() && !busy && !view?.playing &&
      !document.querySelector("dialog[open]") && host.contains(document.elementFromPoint(x, y)) &&
      !!view?.canDropAt(x, y);
  }
  function refresh() {
    const doc = documents[current];
    if (current !== "text") {
      $("panel-undo").disabled = reading() || !doc.undo.length;
      $("panel-redo").disabled = reading() || !doc.redo.length;
      status();
    }
  }
  function sources(doc) {
    return (doc.sources ??= new SlideSources(
      doc.model,
      (receipt,ticket,fromWorkspace) => {
        const before=doc.point;
        doc.point = Symbol();
        if (!ticket && !fromWorkspace) {
          // A whole-file swap must never undo later work from another port.
          for (const branch of [doc.undo, doc.redo]) {
            const stale = branch.findLastIndex(item => item.restore);
            if (stale >= 0) branch.splice(0, stale + 1);
          }
        }
        if(ticket&&!fromWorkspace){
          if(receipt.intent==="accept"){
            doc.undo.push({ ticket, before, after: doc.point, scope: { summary: slideSummary(receipt, doc.model) } });
            if(doc.undo.length>80)doc.undo.shift();
            doc.redo.length=0;
          }else{
            const from=ticket.undone?doc.undo:doc.redo,to=ticket.undone?doc.redo:doc.undo;
            const i=from.findIndex(item=>item.ticket===ticket);
            if(i>=0)to.push(...from.splice(i,1));
          }
        }
        doc.sample = false;
        if (!fromWorkspace) record(doc, receipt.author?.actor ?? receipt.source.actor, slideSummary(receipt, doc.model));
        if (current === "slide") {
          view?.remote?.(receipt);
          refresh();
        }
      },
      () => doc !== documents.slide || busy || reading()
    ));
  }
  const calculate=input=>call("sheetCalc","",[],input).then(v=>JSON.parse(v.source));
  function bump(doc,scope,localMillis){
    if (doc.family === "sheet") doc.localMillis = localMillis ?? workbookLocalMillis();
    doc.revision=(doc.revision??0)+1;
    if(scope?.structure)doc.structure=(doc.structure??0)+1;
  }
  function publishBatch(doc,{areas,maxStyle,location,apply,undo},accepted,actor,localMillis){
    const before=doc.point;
    apply();
    doc.point=Symbol();
    bump(doc,undefined,localMillis);
    doc.sample=false;
    const scope={areas,summary:(accepted?"接受工作簿建议":"更新单元格")+" · "+location};
    if(accepted){
      doc.undo.push({apply,undo,before,after:doc.point,scope});
      if(doc.undo.length>80)doc.undo.shift();
      doc.redo.length=0;
    }else{
      // A direct commit is outside the user's undo stack. Keep only entries
      // whose inverse cannot touch those cells. Re-key old save points too.
      const clashes=item=>item.scope?.structure||maxStyle>=item.scope?.styleLimit||
        item.scope?.areas?.some(a=>areas.some(b=>a.page===b.page&&[...a.ids].some(id=>b.ids.has(id))));
      for(const branch of [doc.undo,doc.redo]){
        const index=branch.findLastIndex(clashes);
        if(index>=0)branch.splice(0,index+1);
        let cursor=doc.point;
        for(let i=branch.length-1;i>=0;i--){
          const item=branch[i],next=Symbol();
          item.before=branch===doc.undo?next:cursor;
          item.after=branch===doc.undo?cursor:next;
          cursor=next;
        }
      }
    }
    record(doc, actor, scope.summary);
    if(current==="sheet"){
       view.refresh();
       refresh();
    }
  }
  function redraw() {
    view?.destroy?.();
    view = undefined;
    host.replaceChildren();
    toolbar.replaceChildren();
    if (current === "text") return;
    const doc = documents[current];
    const collaborative = current === "slide" ? sources(doc) : null;
    const change = (apply, undo, scope) => {
      if (reading() || busy || doc !== documents[current]) return;
      let event;
      if (collaborative) {
        event = collaborative.local(apply, "change", undefined, scope);
        if (!event) return;
      } else {apply();bump(doc,scope);}
      const before = doc.point;
      doc.point = Symbol();
      doc.undo.push(event ? { event, scope, before, after: doc.point } :
        { apply, undo, scope, before, after: doc.point });
      if (doc.undo.length > 80) doc.undo.shift();
      doc.redo.length = 0;
      doc.sample = false;
      view?.refresh();
      record(doc, "local", event ? slideSummary(event, doc.model) : scope?.summary || "修改工作表");
      refresh();
    };
    view = families[current].mount({
      host,
      toolbar,
      model: doc.model,
      media: doc.media,
      calculate,
      sheetStamp: () => sheetStamp(doc),
      reading: reading(),
      change,
      notify, ask,
    });
    if (doc.position) view.goTo(current === "sheet" ? doc.position : doc.position.page);
    refresh();
  }
  function history(redo) {
    if (reading() || busy || view?.playing || document.querySelector("dialog[open]")) return;
    if (current === "text") return wordHistory(redo);
    const doc = documents[current];
    const from = redo ? doc.redo : doc.undo,
      to = redo ? doc.undo : doc.redo;
    const item = from.pop();
    if (!item) return;
    if (item.restore) {
      swap(doc, redo ? item.next : item.previous);
    } else if(item.ticket){
      if(!item.ticket.run(redo)){
         from.push(item);
         notify("此建议之后有冲突修改，无法安全撤销或重做。");
         return;
      }
    }else if (current === "slide") {
      const event = doc.sources.local(
        undefined,
        redo ? "redo" : "undo",
        item.event,
        item.scope
      );
      if (!event) {
        from.push(item);
        notify("其他来源已修改同一内容，无法安全撤销或重做。");
        return;
      }
      item.event = event;
      view.followSelection();
    } else if (redo) item.apply();
    else item.undo();
    if(current==="sheet" && !item.restore)bump(doc,item.scope);
    to.push(item);
    doc.point = redo ? item.after : item.before;
    view.refresh();
    record(doc, "local", item.event ? slideSummary(item.event, doc.model) :
      (redo ? "重做" : "撤销") + (item.restore ? item.revisionLabel : item.scope?.summary || "编辑"));
    refresh();
  }
  function show(k, replacement) {
    if (busy && !replacement) return;
    documents[current].name = $("name").value;
    if (current !== "text") documents[current].position = position(documents[current]);
    if (replacement) {
      documents[k]?.sources?.close();
      documents[k]?.workbook?.close();
      documents[k] = replacement;
    }
    if (!documents[k]) documents[k] = example(k, false);
    current = k;
    document.body.dataset.family = k;
    const doc = documents[k];
    $("name").value = doc.name;
    $("formats").replaceChildren(...families[k].formats.map(ext => new Option(ext.toUpperCase(), ext)));
    $("formats").value = doc.format || families[k].formats[0];
    $("file-new").lastChild.textContent = "新建" + families[k].label;
    $("file-export").lastChild.textContent = "下载 " + $("formats").value.toUpperCase();
    $("fileMenu").hidden = true;
    $("find").hidden = true;
    if (k !== "text" && !doc.family) {
      doc.family = k;
      doc.position = doc.model.savedPosition;
      delete doc.model.savedPosition;
      publish(doc, "init", { repo: "r" + crypto.randomUUID(), opened: !!doc.format,
        model: doc.format ? undefined : doc.model, position: doc.position || { page: doc.model.active || 0 } });
    }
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
  async function open(k, file, ext, handle, data) {
    if (busy || !canReplace(k)) return false;
    busy = true;
    status();
    try {
      const value = await call("panelOpen", ext, [], data ?? new Uint8Array(await file.arrayBuffer()));
      const model = JSON.parse(value.source);
      show(k, { target: fileTarget(handle, file, ext), name: documentName(file, ext), format: documentFormat(ext), model, media: value.media, undo: [], redo: [] });
      return true;
    } catch (error) { notify("无法打开文件。" + error.message); return false; }
    finally { busy = false; status(); }
  }
  const serialize = () => JSON.stringify(content(documents[current]));
  async function download(preferred, mode = "download") {
    if (busy) return;
    const doc = documents[current], original = mode === "write" && doc.target;
    const ext = original?.ext || preferred || $("formats").value, point = doc.point;
    const name = ($("name").value.trim() || "Scoop Office") + "." + ext;
    const native = ext === families[current].native;
    busy = true;
    status();
    try {
      const plan = await destination(mode, original, name, ext);
      if (plan.cancelled) { if (plan.message) notify(plan.message); return; }
      const { bytes } = await call("panelSave", ext, [], serialize(), () => !native || !doc.historyError);
      if (native && doc.historyError) throw doc.historyError;
      if (!bytes?.length) throw new Error("没有可下载的内容");
      const { saved, target } = await deliver(plan, name, new Blob([bytes], { type:"application/octet-stream" }), notify, exportFile);
      if (plan.as && target) {
        doc.target = target;
        $("name").value = doc.name = documentName(target.handle, ext);
        doc.format = ext;
      }
      if (saved) {
        doc.savedPoint = point;
        doc.savedBasis = doc.basis;
        if (native) doc.savedMeta = doc.meta;
        doc.sources?.markSaved();
      }
    } catch (error) { notify("保存失败。" + error.message); }
    finally { busy = false; status(); }
  }
  $("formats").onchange = () => {
    documents[current].format = $("formats").value;
    $("file-export").lastChild.textContent = "下载 " + $("formats").value.toUpperCase();
    status();
  };
  commandHint($("panel-undo"), "撤销");
  commandHint($("panel-redo"), "重做");
  $("panel-undo").onclick = () => history(false);
  $("panel-redo").onclick = () => history(true);
  document.addEventListener("keydown", event => {
    if (current === "text" || event.isComposing || document.querySelector("dialog[open]") || !(event.metaKey || event.ctrlKey)) return;
    if (["INPUT", "TEXTAREA"].includes(event.target.tagName) || event.target.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    history(key === "y" || event.shiftKey);
  });
  return {
    get document() { return documents[current]; },
    get current() { return current; }, get busy() { return busy; }, get playing() { return !!view?.playing; },
    dirty: () => dirty(current), anyDirty: () => Object.keys(documents).some(dirty),
    open, show, download, redraw, history, historyCommand, preview, canDropAt,
    dropText: (text, x, y) => canDropAt(x, y) && view.dropText(text, x, y),
    dropImage: (file, x, y) => canDropAt(x, y) && view.dropImage(file, x, y),
    nativeFormat: () => families[current].native || "wordlite",
    pdf: () => call("pdf", current, [], current === "text" ? "" : serialize()),
    revoke(){
      documents.slide?.sources?.revoke();
      documents.sheet?.workbook?.close();
      if(documents.sheet)delete documents.sheet.workbook;
    },
    connectWorkbook(source,access){
      const doc=documents.sheet;
      if(!doc)throw Error("请先打开工作簿");
      sheetStamp(doc);
      doc.workbook??=workbookConnections(doc,calculate,()=>doc!==documents.sheet||busy||reading()||current!=="sheet",
        (change,accepted,actor,localMillis)=>publishBatch(doc,change,accepted,actor,localMillis));
      return doc.workbook.connect(source,access);
    },
    connectPresentation(source,access){
      if(!documents.slide)throw Error("请先打开演示文稿");
      return sources(documents.slide).connect(source,access);
    },
    get target() { return documents[current].target; },
    bindWordFile(target) { documents.text.target = target; },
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
