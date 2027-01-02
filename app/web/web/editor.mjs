import { loadingScreen } from "./loading.mjs";
import { commandHint } from "./shortcuts.mjs";
import { fileTarget, destination, deliver } from "./file-access.mjs";
import { showWordForm, captureFrame } from "./word-forms.mjs";
import { showContextMenu, watchMenuScroll } from "./context-menu.mjs";
import { clipboardAction } from "./clipboard.mjs";
import { fontPicker, syncFont } from "./type-controls.mjs";
import { createHome, exportFile } from "./home.mjs";
import { createWordDrops } from "./word-drop.mjs";
import { createWorkspace, documentFormat, documentName, familyOf } from "./workspace.mjs";
import { textConnections } from "./text-sources.mjs";
import { createAssistant } from "./assistant.mjs";
import { createCollaboration } from "./collaboration.mjs";
import { createPrinter } from "./print.mjs";
import { Session, screenCachePages } from "./session.mjs";
import { decorate } from "./icons.mjs";

const $ = id => document.getElementById(id);
const viewport = $("viewport"), paper = $("paper"), ime = $("ime");
const small = matchMedia("(max-width:880px)");
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
for (const element of document.querySelectorAll("[data-icon]")) decorate(element);

let savedHistoryId = "0", savedCollaborationVersion = "0";
let wordLiteFile = false;
let state, changed = false, reading = false, current = 0, scale = 1;
let fit = small.matches, timer, fileBusy = false, composing = false;
let stopped = false;
const loading = loadingScreen($("loading"));
const session = new Session({ onLoad:loading.update, progress, complete, ink, fail, warn: notify,
  presenceChanged: () => { if (state && !stopped) refreshGeometry(); },
  readingPoint: () => {
    if (!state || workspace.current !== "text" || !viewport.clientHeight) return;
    const top = viewport.scrollTop;
    if (state.readingPoint?.navigation === navigation && state.readingPoint.top === top)
      return state.readingPoint;
    return { top, navigation, args:[current, Math.max(0, top - inset), pageHeight, viewport.clientHeight] };
  },
});
const call = (kind, text = "", args = [], data = "", allowed) =>
  session.request({kind, text, args, data}, allowed);
function notify(message) {
  clearTimeout(timer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  timer = setTimeout(() => { $("toast").hidden = true; }, 4200);
}
function fail(error) {
  if (stopped) return;
  stopped = true;
  assistant.release(true);
  $("status").textContent = "加载失败";
  loading.fail("请使用支持 WebAssembly GC 的新版浏览器，并检查网络连接。");
  notify(error);
}
const workspace = createWorkspace({
  notify, ask, call, status, focus: focusEditor, reading: () => reading,
  wordHistory: redo => action(redo ? "重做" : "撤销"),
  wordChanged: () => changed, onRevision: () => collaboration.changed(false, true),
  onSwitch: kind => {
    collaboration.changed(true);
    stopDrag();
    assistant.resume();
    if (kind === "text") { updateControls(); resize(); schedule(); }
    else ime.blur();
  }
});
let collaboration;
const wordSources=textConnections({
  call,apply,version:()=>state?.generation,
  diagnose:payload=>session.view.run({kind:"diagnose",data:JSON.stringify(payload)}),
  blocked:()=>!state||reading||fileBusy||composing||stopped||workspace.current!=="text"
});
export const connectText=wordSources.connect;
export function connectWorkbook(source,access){
  return workspace.connectWorkbook(source,access);
}
// Embedders supply their own transport and authenticated source identity.
export function connectPresentation(source, access) {
  return workspace.connectPresentation(source, access);
}
const assistant = createAssistant({
  call: (kind, action, args, data, allowed) => workspace.current === "text"
    ? call(kind, action, args, data, allowed) : workspace.historyCommand(action, data, allowed),
  apply: result => {
    if (workspace.current === "text") apply(result);
    else collaboration.changed(false, true);
  },
  focus:focusEditor,
  onOpen: () => collaboration?.close(),
  viewVersion: id => collaboration?.inspectVersion(id),
  handoff: action => collaboration.handoff(action),
  refreshActivity: () => collaboration.refresh(),
  refreshGeometry,
  editor: () => ({
    family:workspace.current, document:workspace.document,
    selected: workspace.current === "text" ? state?.selected || "" : "", division:collaboration?.division, taken:collaboration?.taken,
    editing: document.activeElement === ime, busy:fileBusy || workspace.busy || stopped, reading, composing,
    active: $("home").hidden && !stopped && !workspace.playing,
  }),
});
collaboration = createCollaboration({
  previewPanel: workspace.preview,
  call: (kind, action, args, data, allowed) => workspace.current === "text"
    ? call(kind, action, args, data, allowed) : workspace.historyCommand(action, data, allowed),
  apply: (...args) => { if (workspace.current === "text") apply(...args); },
  focus: focusEditor,
  save: () => workspace.current === "text" ? save("save") : workspace.download(workspace.nativeFormat()),
  editor: () => ({ active: !stopped, family: workspace.current, format: workspace.nativeFormat(),
    busy: fileBusy || workspace.busy || stopped, reading, composing }),
  updateAssistant: () => assistant.update(),
  invite: () => assistant.invite(),
});
const dropBlocked = () => fileBusy || composing || stopped || workspace.playing;
const wordDrops = createWordDrops({
  paper, session, notify, state: () => state, bitmap: page => bitmaps.get(page),
  enabled: () => state && !reading && !dropBlocked() && !workspace.busy &&
    workspace.current === "text" && $("home").hidden && !document.querySelector("dialog[open]"),
  async commit(action, args, data, current) {
    const result = await call("drop", action, args, data, current);
    if (!result.generation) return false;
    apply(result, false, true);
    focusEditor();
    return true;
  }
});
const home = createHome({ workspace, focus:focusEditor, status, notify, onOpen:openFile,
  wordDrops, dropBlocked,
  onVisibility: () => { if (state) stopDrag(); assistant.resume(); },
  reset: key => key === "text" ? replaceDocument("new") : workspace.reset(true, key)
});
const printDocument = createPrinter({ workspace, notify, enabled: () => !!state && !fileBusy && !composing && !stopped });
call("state").then(async result => {
  await loadWordTools();
  apply(result, true);
  $("loading").hidden = true;
  document.querySelector("header").inert = false;
  workspace.show("text");
  const params = new URLSearchParams(location.search);
  if (params.get("readonly") === "1") $("mode").click();
  if (["slide", "sheet"].includes(params.get("app"))) workspace.show(params.get("app"));
  home.ready();
  if (!small.matches) focusEditor();
}).catch(error => fail(error.message));
function focusEditor() {
  if (home.visible || !state || workspace.current !== "text" || document.querySelector("dialog[open]") || fileBusy) return;
  placeInput();
  ime.focus({ preventScroll: true });
}
for (const [id, label, description] of [
  ["open","打开"], ["search","查找","查找与替换"], ["go-home","起始页","返回起始页"],
  ["ai-open","AI 助手"], ["collab-open","协作","协作与版本历史"],
]) commandHint($(id), label, description);
for (const [action, label] of [["open","打开"],["pdf","导出 PDF"],["print","打印"]])
  commandHint(document.querySelector('[data-file="' + action + '"]'), label);
function status() {
  const dirty = workspace.dirty();
  const busy = fileBusy || workspace.busy;
  assistant.update();
  collaboration.controls();
  $("go-home").disabled = busy;
  $("surface").inert = busy;
  $("panel-tools").inert = busy;
  $("panel-actions").inert = busy;
  for (const id of ["formats", "download", "write", "mode", "files", "open", "name"]) $(id).disabled = busy;
  const path = workspace.target?.handle.name;
  $("write").hidden = !path;
  const saveLabel = path ? "保存到 " + path : "保存副本";
  commandHint($("write"), "保存", saveLabel);
  commandHint(document.querySelector('[data-file="write"]'), "保存", saveLabel);
  commandHint(document.querySelector('[data-file="save-as"]'), "另存为", "另存为 " + $("formats").value.toUpperCase());
  $("status").textContent = busy ? "正在处理文件…" : dirty ? "有未保存的更改" : "本地文档";
  if (!home.visible) document.title = (dirty ? "• " : "") + ($("name").value || "未命名") + " · Scoop Office";
}
function apply(next, reset = false, reveal = false) {
  wordDrops.clear();
  const redraw = next.generation !== state?.generation;
  const committed = !reset && next.revision !== state?.revision;
  const wasDirty = changed;
  // Raster generations are monotonic even when undo returns to the saved node.
  if (reset || !state) {
    savedHistoryId = next.historyId;
    savedCollaborationVersion = next.collaborationVersion;
  }
  changed = next.historyId !== savedHistoryId || next.collaborationVersion !== savedCollaborationVersion;
  if (changed) workspace.setSample(false);
  next.count = reset ? 1 : state.count;
  // A new file has no trusted extent. An edit does: retain the last
  // committed count until the pager has closed more pages or finished.
  next.confirmed = !reset && state.confirmed;
  next.complete = !redraw && state.complete;
  next.closed = redraw ? 0 : state.closed;
  next.reveal = reveal;
  if (!redraw && !reveal && !reset) next.readingPoint = state?.readingPoint;
  state = next;
  if (workspace.current === "text") collaboration.changed(reset, committed);
  if (committed) {
    wordSources.committed();
  }
  if (reset) {
    current = 0;
    viewport.scrollTo(0, 0);
    $("thumbs").scrollTop = 0;
    $("find").hidden = true;
  }
  if (redraw) {
    if (reset || paper.dataset.width !== String(state.width) || paper.dataset.height !== String(state.height))
      syncPages(reset);
    else {
      counter();
      updateChars();
    }
  }
  if (redraw && !reset) prioritizeEdit();
  updateSelection();
  updateControls();
  syncHeadings();
  // Preserve the last caret until its new geometry and pixels are ready.
  if (reset) overlay();
  if (!redraw) refreshGeometry();
  if (next.message) notify(next.message);
  if (reset || changed !== wasDirty) status();
  schedule();
}

const graphemes=typeof Intl.Segmenter==="function"?new Intl.Segmenter("zh-CN",{granularity:"grapheme"}):null;
let lastSelection;
function updateSelection(){
  const text=state.selected||"";
  if(text===lastSelection)return;
  lastSelection=text;
  assistant.update();
  const hint=$("selected-count");
  hint.hidden=!text;
  if(!text)return;
  let count=0;
  for(const item of graphemes?graphemes.segment(text):text)count++;
  hint.textContent="已选 "+count.toLocaleString("zh-CN")+" 个字符";
}
function updateChars() {
  $("chars").textContent = state.chars.toLocaleString("zh-CN") + " 字符";
}
function counter() {
  const label = state.confirmed ? String(state.count) : "…";
  $("count").textContent = label;
  $("total").textContent = state.confirmed ? label : "已排 " + state.closed + " 页";
  paper.dataset.generation = state.generation;
  paper.dataset.pages = state.count;
  paper.dataset.closed = state.closed;
  paper.dataset.phase = state.complete ? "complete" : "paginating";
}

function progress(info) {
  if (state?.generation !== info.generation || state.complete) return;
  state.closed = Math.max(state.closed, info.count);
  // Keep a provisional scroll extent while the page field accepts direct
  // jumps beyond the frontier. Growing estimates never move the viewport.
  const needed = Math.max(state.count, info.count, state.confirmed ? 0 : Math.min(info.estimate, 4096));
  if (needed !== state.count) {
    state.count = needed;
    syncPages(false);
  } else counter();
}

async function complete(result) {
  if (result.generation !== state?.generation) return;
  const top = viewport.scrollTop, page = current;
  const initial = bitmaps.get(page);
  let correction;
  const held = state.readingPoint;
  if (held && held.navigation === navigation && held.top === top) {
    try { correction = await session.restoreReading(held, pageHeight, viewport.clientHeight); }
    catch { /* Keep the current scroll offset if this line no longer exists. */ }
  } else if (initial?.generation === result.generation && initial.preview) {
    try {
      correction = await session.correction(page, Math.max(0, top - inset), pageHeight, viewport.clientHeight);
    } catch (error) { notify(error.message); }
  }
  if (result.generation !== state.generation) return;
  const follow = current === page && viewport.scrollTop === top && (!held || held.navigation === navigation);
  state.readingPoint = undefined;
  state.confirmed = state.complete = true;
  state.count = state.closed = result.count;
  if (pages.length !== result.count) syncPages(false);
  else counter();
  if (follow && Number.isFinite(correction)) {
    const offset = correction + Math.min(inset, top);
    if (Math.abs(offset - top) > 1) viewport.scrollTop = offset;
  }
  // Do not spend a frame waiting to submit a known visible edit.
  if (editing) paint(viewport.scrollTop - inset);
  else schedule();
}

// Native scrolling also fires when pagination removes pages, the browser
// clamps scrollTop, or a preview anchor is corrected. Only navigation by the
// user supersedes an edit, even while the edit worker has yet to acknowledge it.
let geometryTicket = 0, navigation = 0;
function cancelReveal() {
  navigation++;
  if (state) state.reveal = false;
}

function nearestDelta(start, end, low, high) {
  const pad = clamp((high - low - (end - start)) / 2, 0, 24);
  if (start < low + pad) return start - low - pad;
  if (end > high - pad) return end - start > high - low ? start - low : end - high + pad;
  return 0;
}

// Use layout geometry, even when the toolbar or Find field has focus and
// CSS hides the blinking caret. Keep a preview reveal pending for final flow.
function revealCaret(owner, caret) {
  if (!owner.reveal || !caret || !pages[caret.page] || workspace.current !== "text") return;
  const page = pages[caret.page].sheet.getBoundingClientRect();
  const view = viewport.getBoundingClientRect();
  if (!page.width || !page.height || !viewport.clientHeight) return;
  const left = page.left + caret.x * page.width / owner.width;
  const top = page.top + caret.y * page.height / owner.height;
  const right = left + Math.max(2, caret.w * page.width / owner.width);
  const bottom = top + caret.h * page.height / owner.height;
  const x = view.left + viewport.clientLeft, y = view.top + viewport.clientTop;
  const dx = nearestDelta(left, right, x, x + viewport.clientWidth);
  let upper = y;
  if (!$("find").hidden) {
    const box = $("find").getBoundingClientRect();
    if (left - dx < box.right && right - dx > box.left && box.bottom + bottom - top <= y + viewport.clientHeight)
      upper = Math.max(upper, box.bottom);
  }
  const dy = nearestDelta(top, bottom, upper, y + viewport.clientHeight);
  if (owner.complete) owner.reveal = false;
  if (Math.abs(dx) >= .5 || Math.abs(dy) >= .5) {
    viewport.scrollBy({left:dx, top:dy, behavior:"instant"});
    placeInput();
    schedule();
  }
}
async function refreshGeometry() {
  const owner = state, ticket = ++geometryTicket;
  if (!owner.complete && bitmaps.get(current)?.generation !== owner.generation) return;
  try {
    const result = await session.geometry(current, owner.generation, owner.complete);
    if (owner !== state || ticket !== geometryTicket) return;
    showGeometry(owner, result);
  } catch (error) { notify(error.message); }
}
function showGeometry(owner, result) {
  owner.caret = result.caret;
  owner.boxes = result.boxes;
  owner.presence = result.presence;
  overlay();
  revealCaret(owner, result.caret);
}
async function edit(kind, text = "", args = [current], data = "", reveal = true) {
  if (!state || fileBusy || workspace.current !== "text") return;
  if (reading && !(kind === "goHeading" && !text) && !["move", "hit"].includes(kind) && !(kind === "command" && text === "全选")) return;
  const started = navigation;
  try {
    const result = await call(kind, text, args, data);
    apply(result, false, reveal && started === navigation);
  }
  catch (error) { notify(error.message); }
}

// The viewport and the authoritative pager have independent workers. A
// late preview must not delay an available final frame (or overwrite it).
const rendering = new Set();
let scheduled = false, pageHeight = 0, gap = 24, inset = 26;
let editing = false, settle, preview, checkInk, lastInk = -Infinity;
// Back-to-back keystrokes can share a full-page repaint. A single keystroke
// can still be checked immediately. These limits never delay pagination.
const burstGap = 120, maxCheckDelay = 240;
const pages = [], bitmaps = new Map();
function prioritizeEdit() {
  editing = true;
  clearTimeout(settle);
  // Let a fast incremental solve win. Slow documents still use the
  // independent viewport worker without waiting for pagination to finish.
  if (!preview) preview = setTimeout(() => {
    preview = null;
    if (!state.complete) paint(viewport.scrollTop - inset);
  }, session.preferViewport ? 0 : 16);
  settle = setTimeout(() => { editing = false; schedule(); }, 320);
}
function discard(i) {
  bitmaps.delete(i);
  const {image, mini, sheet} = pages[i];
  image.width = image.height = 0;
  mini.replaceChildren();
  delete sheet.dataset.raster;
}
function syncPages(reset) {
  if (reset) {
    clearTimeout(settle);
    clearTimeout(preview);
    clearTimeout(checkInk);
    checkInk = null;
    lastInk = -Infinity;
    editing = false;
    preview = null;
    for (const i of bitmaps.keys()) discard(i);
  }
  while (pages.length > state.count) {
    discard(pages.length - 1);
    const { sheet, thumb } = pages.pop();
    sheet.remove();
    thumb.remove();
  }
  while (pages.length < state.count) {
    const index = pages.length;
    const sheet = document.createElement("section"), image = document.createElement("canvas");
    sheet.className = "sheet";
    sheet.dataset.page = index;
    sheet.dataset.label = "第 " + (index + 1) + " 页";
    image.setAttribute("role", "img");
    image.setAttribute("aria-label", sheet.dataset.label);
    image.width = image.height = 0;
    sheet.append(image);
    paper.append(sheet);
    const thumb = document.createElement("button"), mini = document.createElement("span");
    mini.className = "mini";
    mini.setAttribute("aria-hidden", "true");
    thumb.append(mini, String(index + 1));
    thumb.title = sheet.dataset.label;
    thumb.onclick = () => {
      goTo(index);
      if (small.matches) fold(true);
    };
    $("thumbs").append(thumb);
    pages.push({ sheet, image, thumb, mini });
  }
  counter();
  updateChars();
  paper.dataset.width = state.width;
  paper.dataset.height = state.height;
  resize();
  current = Math.min(current, pages.length - 1);
  markPage(current);
}
function markPage(i) {
  pages[current]?.thumb.classList.remove("active");
  current = i;
  const thumb = pages[i]?.thumb;
  if (!thumb) return;
  thumb.classList.add("active");
  if (document.activeElement !== $("page")) $("page").value = i + 1;
  const box = thumb.getBoundingClientRect(), rail = $("thumbs").getBoundingClientRect();
  if (box.bottom > rail.bottom || box.top < rail.top) thumb.scrollIntoView({ block: "nearest" });
}
function resize() {
  if (!state) return;
  inset = parseFloat(getComputedStyle(paper).paddingTop);
  if(fit)scale=Math.max(.15,Math.min(2,(viewport.clientWidth-(small.matches?28:68))/state.width,
    fit==="page"?(viewport.clientHeight-2*inset)/state.height:2));
  const ratio = state.width + "/" + state.height;
  pageHeight = state.height * scale;
  paper.style.setProperty("--page-width", state.width * scale + "px");
  paper.style.setProperty("--page-height", pageHeight + "px");
  paper.style.setProperty("--page-scale", scale);
  $("thumbs").style.setProperty("--page-ratio", ratio);
  if (state.presence?.length) overlay();
  $("scale").textContent = Math.round(scale * 100) + "%";
  $("zoom").value = Math.round(scale * 100);
  $("fit").classList.toggle("active",!!fit&&fit!=="page");
  $("whole-page").classList.toggle("active",fit==="page");
  $("fit").setAttribute("aria-pressed",String(!!fit&&fit!=="page"));
  $("whole-page").setAttribute("aria-pressed",String(fit==="page"));
  placeInput();
  schedule();
}
function zoom(to) {
  cancelReveal();
  const top = viewport.scrollTop / (pageHeight + gap);
  fit = to === "page"?"page":to==="fit";
  if (!fit) scale = clamp(to, .4, 2);
  resize();
  viewport.scrollTop = fit==="page"?current*(pageHeight+gap):top * (pageHeight + gap);
}
const headings = $("headings");
let headingGeneration, pendingHeadings;
async function syncHeadings() {
  if (!state || headings.hidden || document.body.classList.contains("folded")) return;
  const version = state.generation;
  if (version !== headingGeneration) {
    if (pendingHeadings === version) return;
    pendingHeadings = version;
    try {
      const result = await call("headings");
      if (version !== state.generation || pendingHeadings !== version) return;
      const items = JSON.parse(result.source);
      const options = items.map(({ level, start, text }) => {
        const option = new Option("\u2002".repeat(Math.max(0, level - 1)) + text, String(start));
        option.title = text;
        option.dataset.level = level;
        return option;
      });
      const top = headings.scrollTop;
      headings.replaceChildren(...options);
      $("no-headings").hidden = headings.hidden || !!options.length;
      headings.scrollTop = top;
      headingGeneration = version;
    } catch (error) {
      notify(error.message);
      return;
    } finally {
      if (pendingHeadings === version) pendingHeadings = undefined;
    }
  }
  const offset = state.position[2];
  let lo = 0, hi = headings.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (Number(headings.options[mid].value) > offset) hi = mid;
    else lo = mid + 1;
  }
  if (headings.selectedIndex !== lo - 1) headings.selectedIndex = lo - 1;
}
function headingView(enable) {
  headings.hidden = !enable;
  $("thumbs").hidden = enable;
  $("show-headings").setAttribute("aria-pressed", String(enable));
  $("show-pages").setAttribute("aria-pressed", String(!enable));
  $("no-headings").hidden = !enable || headingGeneration !== state?.generation || !!headings.length;
  if (enable) syncHeadings();
  else markPage(current);
  schedule();
}
$("show-headings").onclick = () => headingView(true);
$("show-pages").onclick = () => headingView(false);
function jumpToHeading() {
  if (headings.selectedIndex < 0 || !state) return;
  edit("goHeading", "", [current, headingGeneration, Number(headings.value)]);
  if (small.matches) fold(true);
}
headings.onchange = jumpToHeading;
// The list box retains its native keyboard navigation. Delay pointer selection
// until release so that dragging never replaces the current text selection.
let chapterDrag;
function clearChapterDrag() {
  if (!chapterDrag) return;
  const { id, source, target } = chapterDrag;
  chapterDrag = null;
  delete source.dataset.dragging;
  if (target) delete target.dataset.drop;
  if (headings.hasPointerCapture(id)) headings.releasePointerCapture(id);
}
function chapterUnderPointer(event) {
  const rect = headings.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX >= rect.right) return;
  const y = event.clientY;
  if (y < rect.top || y >= rect.bottom) return;
  let a = 0, b = headings.length;
  while (a < b) {
    const mid = (a + b) >>> 1;
    if (headings.options[mid].getBoundingClientRect().bottom <= y) a = mid + 1;
    else b = mid;
  }
  return headings.options[a];
}
headings.addEventListener("pointerdown", event => {
  if (reading || fileBusy || !event.isPrimary || event.button !== 0 || headingGeneration !== state?.generation) return;
  const source = chapterUnderPointer(event);
  if (!source || event.clientX > headings.getBoundingClientRect().left + headings.clientWidth) return;
  event.preventDefault();
  headings.focus({ preventScroll:true });
  chapterDrag = { source, id:event.pointerId, y:event.clientY, version:headingGeneration };
  headings.setPointerCapture(event.pointerId);
});
headings.addEventListener("pointermove", event => {
  const drag = chapterDrag;
  if (!drag || event.pointerId !== drag.id) return;
  if (reading || drag.version !== state?.generation) return clearChapterDrag();
  if (!drag.active && Math.abs(event.clientY - drag.y) < 4) return;
  drag.active = true;
  drag.source.dataset.dragging = "true";
  if (drag.target) delete drag.target.dataset.drop;
  const box = headings.getBoundingClientRect();
  if (event.clientY < box.top + 18) headings.scrollTop -= 12;
  if (event.clientY > box.bottom - 18) headings.scrollTop += 12;
  const option = chapterUnderPointer(event);
  drag.target = null;
  if (!option || option === drag.source) return;
  const rect = option.getBoundingClientRect();
  const fraction = (event.clientY - rect.top) / rect.height;
  drag.target = option;
  drag.place = fraction < .32 ? "before" : fraction > .68 ? "after" : "inside";
  option.dataset.drop = drag.place;
});
headings.addEventListener("pointerup", event => {
  const drag = chapterDrag;
  if (!drag || drag.id !== event.pointerId) return;
  clearChapterDrag();
  if (reading || drag.version !== state?.generation) return;
  if (!drag.active) {
    headings.selectedIndex = drag.source.index;
    jumpToHeading();
  } else if (drag.target) {
    edit("goHeading", drag.place, [current, drag.version, +drag.source.value, +drag.target.value]);
  }
});
headings.addEventListener("pointercancel", clearChapterDrag);
headings.addEventListener("lostpointercapture", clearChapterDrag);
headings.onkeydown = e => {
  if (e.key === "Escape" && chapterDrag) { clearChapterDrag(); e.preventDefault(); return; }
  if (!reading && e.altKey && ["ArrowUp", "ArrowDown"].includes(e.key) && headings.selectedIndex >= 0) {
    e.preventDefault();
    const step = e.key === "ArrowDown" ? 1 : -1;
    const source = headings.options[headings.selectedIndex];
    let target = source.index + step;
    while (headings.options[target] && +headings.options[target].dataset.level > +source.dataset.level) target += step;
    const option = headings.options[target];
    if (option && option.dataset.level === source.dataset.level)
      edit("goHeading", step > 0 ? "after" : "before", [current, headingGeneration, +source.value, +option.value]);
    return;
  }
  if (e.key === "Enter") { e.preventDefault(); jumpToHeading(); focusEditor(); }
};
const reopen = $("reopen-nav"), stage = reopen.parentElement;
commandHint($("side"), "导航窗格", "文档导航 · 页面和目录");
commandHint(reopen, "导航窗格", "打开导航窗格");
commandHint($("fold"), "导航窗格", "收起导航窗格");
stage.addEventListener("pointermove", event => {
  if (workspace.current !== "text" || !document.body.classList.contains("folded")) return;
  const {left, top} = stage.getBoundingClientRect();
  const x = event.clientX - left, y = event.clientY - top;
  reopen.classList.toggle("near", event.buttons === 0 && x >= 0 && x < 80 && y >= 0 && y < 64);
});
stage.addEventListener("pointerleave", () => reopen.classList.remove("near"));
$("document-nav").oncontextmenu = event => {
  const heading = headings.hidden ? null : chapterUnderPointer(event);
  const thumb = event.target.closest("#thumbs button");
  const items = [];
  if (heading) items.push({label:"转到标题", action:() => {
    headings.selectedIndex = heading.index;
    jumpToHeading();
  }}, null);
  if (thumb) items.push({label:"转到此页", action:() => thumb.click()}, null);
  showContextMenu(event, [...items,
    {label:"目录", enabled:headings.hidden, action:() => headingView(true)},
    {label:"页面缩略图", enabled:!headings.hidden, action:() => headingView(false)}, null,
    {label:"收起导航窗格", action:() => fold(true)}
  ]);
};
reopen.onclick = () => fold(false);
function fold(hide) {
  reopen.classList.remove("near");
  document.body.classList.toggle("folded", hide);
  $("side").classList.toggle("active", !hide);
  $("side").setAttribute("aria-expanded", String(!hide));
  if (!hide) syncHeadings();
  resize();
}
fold(small.matches);
$("side").onclick = () => fold(!document.body.classList.contains("folded"));
$("fold").onclick = () => fold(true);
$("zoom").oninput = event => zoom(+event.target.value / 100);
$("smaller").onclick = () => zoom(scale - .1);
$("larger").onclick = () => zoom(scale + .1);
$("scale").onclick = () => zoom(1);
$("fit").onclick = () => zoom("fit");
$("whole-page").onclick=()=>zoom("page");
function goTo(index) {
  if (!state) return;
  cancelReveal();
  if (!state.complete && index >= state.count) {
    state.count = Math.max(state.count, Math.min(index + 2, 4096));
    syncPages(false);
  }
  const i = clamp(index, 0, pages.length - 1);
  viewport.scrollTop = i * (pageHeight + gap);
  markPage(i);
  schedule();
}
$("page").onchange = () => goTo((parseInt($("page").value, 10) || 1) - 1);
$("page").onfocus = () => $("page").select();
$("page").onkeydown = e => { if (e.key === "Enter") e.target.blur(); };
$("page").onblur = () => { $("page").value = current + 1; };
function schedule() {
  if (scheduled || !state || workspace.current !== "text") return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    const top = viewport.scrollTop - inset;
    const next = clamp(Math.floor((top + Math.min(viewport.clientHeight, pageHeight) * .5 + gap / 2) /
      (pageHeight + gap)), 0, pages.length - 1);
    if (current !== next) { markPage(next); refreshGeometry(); }
    placeInput();
    paint(top);
  });
}
// Pixels are owned by this worker response. Keep the same canvases on
// screen across edits. Only size changes may reset their backing stores.
function ink(i, base, owner) {
  const bitmap = bitmaps.get(i);
  if (i !== current || bitmap?.generation !== base || !bitmap.ready ||
      (!bitmap.exact && bitmap.inkSince === undefined)) return;
  return frame => {
    // A jump, selection change, replacement or newer paint cancels this strip.
    if (state !== owner || state.complete || current !== i || workspace.current !== "text" ||
        bitmaps.get(i) !== bitmap || !pages[i]) return;
    const {image, sheet} = pages[i];
    const {pixelTop:top, pixelHeight:h} = frame;
    if (image.width !== frame.pixelWidth || image.height !== frame.pageHeight ||
        !Number.isInteger(top) || top < 0 || top + h > image.height) return;
    putPixels(image, frame);
    const now = performance.now(), inkSince = bitmap.inkSince ?? now;
    bitmaps.set(i, {...bitmap, generation:owner.generation, exact:false, preview:false, inkSince});
    clearTimeout(checkInk);
    checkInk = null;
    const remaining = maxCheckDelay - (now - inkSince);
    if (now - lastInk < burstGap && remaining > 0) {
      checkInk = setTimeout(() => {
        checkInk = null;
        if (state?.complete) paint(viewport.scrollTop - inset);
      }, Math.min(burstGap, remaining));
    }
    lastInk = now;
    sheet.dataset.raster = owner.generation + "-ink";
    geometryTicket++;
    showGeometry(owner, frame);
  };
}

function putPixels(image, {pixels, pixelWidth:w, pixelHeight:h, pixelTop:top = 0}) {
  const rgba = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  image.getContext("2d", {alpha:false}).putImageData(new ImageData(rgba, w, h), 0, top);
}

function present({image, mini}, frame) {
  const {pixelWidth:w, pixelHeight:h} = frame;
  if (image.width !== w || image.height !== h) {
    image.width = w;
    image.height = h;
  }
  putPixels(image, frame);
  const thumb = mini.firstElementChild ?? document.createElement("canvas");
  const width = Math.min(w, 160), height = Math.max(1, Math.round(h * width / w));
  if (thumb.width !== width || thumb.height !== height) {
    thumb.width = width;
    thumb.height = height;
  }
  thumb.getContext("2d", {alpha:false}).drawImage(image, 0, 0, width, height);
  if (!thumb.parentNode) mini.append(thumb);
}

async function paint(top) {
  if (stopped || !state || workspace.current !== "text") return;
  const owner = state;
  const {generation, complete:exact} = owner;
  if (rendering.has(exact)) return;
  const first = Math.max(0, Math.floor(top / (pageHeight + gap)));
  const last = Math.min(pages.length - 1, Math.floor((top + viewport.clientHeight) / (pageHeight + gap)));
  const priorities = new Set([current]);
  for (let i = first; i <= last; i++) priorities.add(i);
  priorities.add(last + 1);
  priorities.add(first - 1);
  const rail = $("thumbs");
  if (rail.offsetWidth) {
    const stride = pages[0].thumb.offsetHeight + 17;
    const end = Math.min(pages.length, Math.ceil((rail.scrollTop + rail.clientHeight) / stride) + 1);
    for (let i = Math.floor(rail.scrollTop / stride); i < end; i++) priorities.add(i);
  }
  for (const i of bitmaps.keys()) {
    if (bitmaps.size > screenCachePages && !priorities.has(i)) discard(i);
  }
  const i = [...priorities].find(i => {
    const bitmap = bitmaps.get(i);
    if (!pages[i] || (!exact && bitmap?.miss === generation)) return false;
    // A revision never needs speculative repaints of cached neighbouring pages.
    if (bitmap?.ready && !exact && (i !== current || (editing && preview))) return false;
    if (editing && i !== current && (i < first || i > last)) return false;
    if (exact && i === current && checkInk && bitmap?.inkSince !== undefined &&
        bitmap.generation === generation) return false;
    return bitmap?.generation !== generation || bitmap.exact !== exact;
  });
  if (i === undefined) return;
  rendering.add(exact);
  try {
    const withCaret = i === current, requestedGeometry = geometryTicket;
    const result = await session.render(i, generation, exact, true, withCaret);
    if (generation !== state.generation || exact !== state.complete || !pages[i]) return;
    if (!exact && !result.pixels) {
      bitmaps.set(i, { ...bitmaps.get(i), miss:generation });
      return;
    }
    if (!result.pixels) throw new Error("本页绘制失败");
    present(pages[i], result);
    bitmaps.set(i, { generation, exact, ready:true, preview:result.start > 0, bodyPage:result.bodyPage,
      bands:JSON.parse(result.pageBands) });
    pages[i].sheet.dataset.raster = generation + (exact ? "-final" : "-preview");
    if (i === current) {
      // A peer can move while the page is being rasterized without changing
      // the document generation. Never supersede a newer cursor request.
      if (state === owner && withCaret && requestedGeometry === geometryTicket) {
        geometryTicket++;
        showGeometry(owner, result);
      } else refreshGeometry();
    }
  } catch (error) {
    if (generation === state.generation && exact === state.complete && pages[i]) {
      if (!exact) bitmaps.set(i, { ...bitmaps.get(i), miss:generation });
      else {
        discard(i);
        bitmaps.set(i, { generation, exact });
        pages[i].sheet.dataset.label = "本页绘制失败";
        notify(error.message);
      }
    }
  } finally {
    rendering.delete(exact);
    if (editing && exact && state.complete && generation !== state.generation)
      paint(viewport.scrollTop - inset);
    else schedule();
  }
}
for (const event of ["wheel", "pointerdown", "touchmove"])
  viewport.addEventListener(event, cancelReveal, {capture:true, passive:true});
viewport.addEventListener("scroll", schedule, {passive:true});
$("thumbs").addEventListener("scroll", schedule, { passive: true });
new ResizeObserver(resize).observe(viewport);
small.onchange = () => { fold(small.matches); zoom(small.matches ? "fit" : 1); };

// Page-relative coordinates survive zoom and sidebar resize. Markers never
// touch the page canvas, thumbnails, export buffers or editor history.
function overlay() {
  for (const node of paper.querySelectorAll(".selection,.caret,.peer-ink,.peer-caret,.peer-name")) node.remove();
  const add = (box, cls) => {
    const node = document.createElement("div");
    node.className = cls;
    Object.assign(node.style, {
      left: box.x * 100 / state.width + "%", top: box.y * 100 / state.height + "%",
      width: box.w * 100 / state.width + "%", height: box.h * 100 / state.height + "%",
    });
    pages[box.page]?.sheet.append(node);
    return node;
  };
  for (const box of state.presence ?? []) {
    const node = add(box, box.cursor ? "peer-caret" : "peer-ink");
    node.dataset.tone = box.tone;
    node.setAttribute("aria-hidden", "true");
    if (!box.cursor) continue;
    const name = add(box, "peer-name");
    name.dataset.tone = box.tone;
    const space = Math.min(box.margin ?? 54, box.x) * scale - 8;
    name.hidden = space < 23;
    name.textContent = space < 45 && box.name === "AI 助手" ? "AI" : box.name;
    name.style.maxWidth = Math.max(0, space) + "px";
    name.style.transform = "translateY(" + ((box.h * scale - 17) / 2) + "px)";
  }
  for (const box of state.boxes) add(box, "selection");
  if (state.caret) add(state.caret, "caret");
  placeInput();
}
function placeInput() {
  const caret = paper.querySelector(".caret");
  const bind = $("ai-point");
  bind.hidden = true;
  if (!caret) return;
  const rect = caret.getBoundingClientRect();
  if (state?.selected && !bandInput && !composing && !reading && !drag && !fileBusy && rect.height) {
    const view = viewport.getBoundingClientRect();
    if (rect.top >= view.top && rect.bottom <= view.bottom && rect.left >= view.left && rect.left <= view.right) {
      bind.style.left = clamp(rect.left, view.left + 4, view.right - 100) + "px";
      bind.style.top = (rect.top - view.top > 42 ? rect.top - 38 : rect.bottom + 6) + "px";
      bind.hidden = false;
    }
  }
  ime.style.left = clamp(rect.left, 0, innerWidth - (composing ? ime.offsetWidth : 2)) + "px";
  ime.style.top = clamp(rect.top, 0, innerHeight - 35) + "px";
}
let drag, latest, locating = false;
ime.addEventListener("focus", placeInput);

// Keep the field on its sheet as the viewport scrolls, resizes or zooms.
// The page canvas, thumbnails and exports never contain the draft or its caret.
let bandInput, bandCommit;
function bandAt(event) {
  const sheet = event.target.closest(".sheet");
  if (!sheet || reading || event.target === bandInput) return;
  const page = +sheet.dataset.page;
  const rect = sheet.getBoundingClientRect();
  const x = (event.clientX - rect.left) * state.width / rect.width;
  const y = (event.clientY - rect.top) * state.height / rect.height;
  const band = bitmaps.get(page)?.bands?.find(b => x >= 0 && x < b.right && y >= b.top && y < b.bottom);
  if (band) return { page, name:band.name };
}
async function openBand(page, name, pointer) {
  bandInput?.blur();
  if (bandCommit) await bandCommit;
  if (!state || reading || dropBlocked() || workspace.current !== "text" || !pages[page] || bandInput || home.visible) return;
  const { generation, width, height } = state;
  const raster = bitmaps.get(page);
  let bands = raster?.generation === generation && raster.bands;
  if (!bands) {
    // A ribbon command may arrive before the new revision has been painted.
    const worker = state.complete ? session.pager : session.view;
    const result = await worker.run({kind:"hit", text:"bands", args:[page, 0, 0, generation]});
    if (state.generation !== generation || reading || dropBlocked() || workspace.current !== "text" ||
        !pages[page] || home.visible || bandInput) return;
    bands = JSON.parse(result.pageBands || "[]");
  }
  const band = bands.find(b => b.name === name);
  if (!band || band.problem) return notify(band?.problem || "本页正在排版，请稍后重试");
  stopDrag();
  cancelReveal();
  $("find").hidden = true;
  const field = document.createElement("input");
  field.className = "page-band";
  field.setAttribute("aria-label", name);
  field.placeholder = "输入" + name;
  field.title = "回车确认，Esc 取消";
  field.value = field.defaultValue = band.text;
  Object.assign(field.style, {
    left:band.x * 100 / width + "%", top:band.y * 100 / height + "%",
    width:band.w * 100 / width + "%", height:band.h * 100 / height + "%",
  });
  const finish = accept => {
    if (field !== bandInput) return;
    bandInput = null;
    field.remove();
    if (accept && field.value !== band.text && !reading) {
      if (state.generation !== generation) notify("文档已更改，请重新编辑" + name);
      else bandCommit = edit("command", name, [page, generation], field.value, false)
        .finally(() => { bandCommit = null; });
    }
    placeInput();
  };
  field.onblur = () => finish(true);
  field.onkeydown = event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape" || event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      finish(event.key === "Enter");
      focusEditor();
    } else if ((event.ctrlKey || event.metaKey) && ["s","p","o"].includes(event.key.toLowerCase())) {
      field.blur();
    }
  };
  bandInput = field;
  pages[page].sheet.append(field);
  field.scrollIntoView({block:"nearest", inline:"nearest", behavior:"instant"});
  field.focus({preventScroll:true});
  if (pointer) {
    const pos = document.caretPositionFromPoint?.(pointer.clientX, pointer.clientY);
    const at = pos?.offsetNode === field ? pos.offset : field.value.length;
    field.setSelectionRange(at, at);
  } else field.select();
  placeInput();
}
paper.ondblclick = event => {
  const target = bandAt(event);
  if (!target || event.button !== 0 || event.shiftKey) return;
  event.preventDefault();
  openBand(target.page, target.name, event).catch(error => notify(error.message));
};

async function hit(event, extend) {
  const sheet = document.elementFromPoint(event.clientX, event.clientY)?.closest(".sheet");
  if (!sheet || !bitmaps.get(+sheet.dataset.page)?.ready) return;
  const bounds = sheet.getBoundingClientRect();
  latest = [+sheet.dataset.page, (event.clientX - bounds.x) / scale,
    (event.clientY - bounds.y) / scale, Number(extend)];
  if (locating) return;
  locating = true;
  while (latest) {
    const args = latest;
    latest = null;
    await edit("hit", "", args, "", false);
  }
  locating = false;
}
paper.addEventListener("contextmenu", async event => {
  if (event.target === bandInput) return;
  const sheet = event.target.closest(".sheet");
  if (!sheet) return;
  event.preventDefault();
  event.stopPropagation();
  stopDrag();
  const mode = reading;
  let owner = state;
  const valid = () => owner && owner === state && reading === mode && !dropBlocked() &&
    workspace.current === "text" && !workspace.busy && !home.visible && !document.querySelector("dialog[open]");
  if (!valid()) return;

  // A late worker response must not reopen a menu after the next interaction.
  // composedPath() is cleared as soon as synchronous event dispatch ends.
  const path = event.composedPath();
  const pending = new AbortController();
  const cancel = () => pending.abort();
  for (const name of ["keydown","pointerdown"])
    document.addEventListener(name, cancel, {capture:true, signal:pending.signal});
  watchMenuScroll(path, cancel, pending.signal);
  window.addEventListener("blur", cancel, {signal:pending.signal});
  try {
    // Selection commands are ordered, but the geometry worker is independent.
    // Let a preceding keyboard selection reach both replicas before querying it.
    await session.queue;
    if (pending.signal.aborted || !sheet.isConnected || owner.generation !== state?.generation) return;
    owner = state;
    if (!valid()) return;
    const page = +sheet.dataset.page, raster = bitmaps.get(page);
    const rect = sheet.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) * owner.width / rect.width;
    const y = (event.clientY - rect.top) * owner.height / rect.height;
    const exact = raster?.generation === owner.generation ? raster.exact : owner.complete;
    const { source } = await (exact ? session.pager : session.view).run({
      kind:"hit", text:"context", args:[page, x, y, owner.generation, Number(mode)]
    });
    if (!source || !valid() || pending.signal.aborted) return;
    const target = JSON.parse(source);
    if (!target.keep) {
      const affinity = Number(target.upstream);
      const next = await call("place", "", [target.start,affinity,target.end,affinity], "",
        () => valid() && !pending.signal.aborted);
      if (!next.generation) return;
      apply(next);
      owner = next;
    }
    if (!valid() || pending.signal.aborted) return;
    focusEditor();
    const run = name => {
      if (!valid()) return;
      if (name === "复制链接地址")
        return clipboardAction("复制", {read:() => target.url, valid, notify});
      if (name === "查看批注") return notify(target.comment);
      if (name === "删除选区") {
        if (owner.position[0] !== owner.position[2]) return edit("erase");
        return;
      }
      return action(name);
    };
    showContextMenu(event, target.items.map(item => item && {
      label:item.label, command:item.action, enabled:item.enabled, action:() => run(item.action)
    }), path);
  } catch (error) {
    if (!pending.signal.aborted && valid()) notify(error.message);
  } finally {
    pending.abort();
  }
});
paper.onpointerdown = event => {
  if (event.button !== 0 || drag != null || event.target === bandInput || !event.target.closest(".sheet")) return;
  if (event.ctrlKey && /Mac|iPhone|iPad/.test(navigator.platform)) return;
  if (!event.shiftKey && bandAt(event)) {
    // Don't snap the first press of a double click to a body paragraph.
    bandInput?.blur();
    return;
  }
  if (event.pointerType === "mouse") event.preventDefault();
  drag = event.pointerId;
  paper.setPointerCapture(drag);
  focusEditor();
  if (locating || !wordDrops.begin(event)) hit(event, event.shiftKey);
};
paper.onpointermove = event => {
  if (drag === event.pointerId && event.pointerType !== "touch" && !wordDrops.move(event)) hit(event, true);
};
paper.onpointerup = event => {
  if (drag === event.pointerId) wordDrops.release(event, () => hit(event, false));
};
function stopDrag() {
  if (drag == null) return;
  if (paper.hasPointerCapture(drag)) paper.releasePointerCapture(drag);
  drag = null;
  wordDrops.cancel();
  placeInput();
}
paper.onpointercancel = paper.onlostpointercapture = stopDrag;
window.addEventListener("blur", stopDrag);
document.addEventListener("keydown", event => { if (event.key === "Escape") stopDrag(); }, true);

const type = text => { if (text) edit("type", text.replace(/\r\n?/g, "\n")); };
ime.addEventListener("compositionstart", () => {
  composing = true;
  assistant.update();
  collaboration.controls();
  ime.classList.add("composing");
  placeInput();
});
ime.addEventListener("compositionend", event => {
  composing = false;
  ime.classList.remove("composing");
  type(event.data);
  ime.value = "";
  assistant.resume();
  collaboration.controls();
});
ime.onbeforeinput = event => {
  if (event.isComposing || composing) return;
  if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
    event.preventDefault();
    workspace.history(event.inputType === "historyRedo");
  }
};
ime.oninput = event => {
  if (event.isComposing || composing) return;
  if (event.inputType === "deleteContentBackward") edit("erase");
  else if (event.inputType === "deleteContentForward") edit("erase", "", [current, 1]);
  else if (event.inputType !== "insertFromComposition") type(ime.value);
  ime.value = "";
};
ime.onpaste = event => {
  event.preventDefault();
  type(event.clipboardData.getData("text/plain"));
};
ime.oncopy = ime.oncut = event => {
  if (!state?.selected) return;
  event.preventDefault();
  event.clipboardData.setData("text/plain", state.selected);
  if (event.type === "cut") edit("erase");
};
// Absolute objects use body page numbers, excluding generated contents pages.
const command = (name, data = "") => edit("command", name, [bitmaps.get(current)?.bodyPage ?? current], data);
document.addEventListener("keydown", event => {
  if (event.isComposing || composing || event.keyCode === 229 || document.querySelector("dialog[open]")) return;
  const key = event.key, letter = key.toLowerCase(), mod = event.ctrlKey || event.metaKey;
  if (workspace.current === "text" && mod && event.shiftKey && !event.altKey && letter === "l") {
    event.preventDefault();
    if (!event.repeat) $("side").click();
    return;
  }
  if (mod && event.shiftKey && !event.altKey && (letter === "a" || letter === "k")) {
    event.preventDefault();
    $(letter === "a" ? "ai-open" : "collab-open").click();
    return;
  }
  if (mod && !event.altKey && letter === "p") {
    event.preventDefault();
    menu(false);
    printDocument(!event.shiftKey);
    return;
  }
  if (workspace.current !== "text") {
    if (key === "Escape") menu(false);
    if (mod && ["s","o"].includes(letter)) {
      event.preventDefault();
      if (letter === "s") { document.activeElement.blur(); saveCurrent(event.shiftKey); }
      else home.choose();
    }
    return;
  }
  if (key === "Escape") {
    menu(false);
    $("find").hidden = true;
    focusEditor();
    return;
  }
  if (mod && (["s", "o", "f"].includes(letter) || (!reading && letter === "h"))) {
    event.preventDefault();
    if (letter === "s") saveCurrent(event.shiftKey);
    if (letter === "o") home.choose();
    if (letter === "f" || letter === "h") showSearch();
    if (letter === "h" && $("query").value) $("replacement").select();
    return;
  }
  if (mod && !event.altKey && (letter === "z" || letter === "y") &&
      (event.target === ime || !(event.target.matches("input, textarea") || event.target.isContentEditable))) {
    if (!home.visible) {
      event.preventDefault();
      workspace.history(letter === "y" || event.shiftKey);
    }
    return;
  }
  if (event.target !== ime && event.target !== viewport) return;
  if (mod && event.shiftKey && !event.altKey && (event.code === "Digit8" || key === "8" || key === "*")) {
    event.preventDefault();
    if (!event.repeat && !event.isComposing) command("显示/隐藏编辑标记");
    return;
  }
  if(mod&&["=","+","-","0"].includes(key)){
    event.preventDefault();
    zoom(key==="0"?1:scale+(key==="-"?-.1:.1));return;
  }
  const shortcut = { a: "全选", b: "加粗", i: "斜体", u: "下划线",l:"居左",e:"居中",r:"居右",j:"两端" };
  if(mod&&key===" ")command("清除格式");
  else if(mod&&letter==="k")action("链接");
  else if(mod&&event.altKey&&letter==="m")action("批注");
  else if(mod&&event.shiftKey&&letter==="e")command("修订");
  else if (mod && shortcut[letter]) command(shortcut[letter]);
  else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(key)) {
    let name = key.replace("Arrow", "");
    if ((mod || event.altKey) && ["Left", "Right"].includes(name)) name = "Word" + name;
    if (mod && (key === "Home" || key === "End")) name = key === "Home" ? "DocumentStart" : "DocumentEnd";
    edit("move", name, [current, Number(event.shiftKey)]);
  } else if (key === "Backspace" || key === "Delete") {
    edit("erase", "", [current, Number(key === "Delete"), Number(mod || event.altKey)]);
  } else if (key === "Tab" && !reading) type("\t");
  else if (key === "Enter" && mod) command("分页符");
  else if (key === "Enter") type(event.shiftKey ? "\u2028" : "\n");
  else return;
  event.preventDefault();
});
const ribbons = {
  开始: "粘贴 剪切 复制 | 字体 字号 字号+ 字号− | 加粗 斜体 下划线 删除线 高亮 字色 自动色 | 样式 | 显示/隐藏编辑标记 居左 居中 居右 两端 段落设置 | 项目符号 编号 行距 段距 | 缩进− 缩进+ | 全选",
  样式: "管理样式 样式 | 标题 正文 | 格式刷 应用格式 清除格式 | 编号模板 多级编号 升级 降级 重新编号 继续编号 自定编号 | 上标 下标",
  段落: "显示/隐藏编辑标记 段落设置 复制段落格式 应用段落格式 清除段落格式 | 居左 居中 居右 两端 分散 | 项目符号 编号 | 缩进− 缩进+ | 行距 单倍行距 1.5倍行距 双倍行距 段前距 段距",
  插入: "图片 屏幕截图 嵌入对象 提取附件 裁剪图片 重置裁剪 移除图片 题注 | 插入表格 表格 表头 上方插行 下方插行 删除行 左侧插列 右侧插列 删除列 删除表格 | 组件 公式 编辑公式 | 文本框 锚定框 目录 更新目录 | 脚注 尾注 链接 移除链接 书签 | 分页符 分栏符 软回车 制表符 特殊符号 | 上标 下标",
  布局: "单栏 双栏 | 横向 纵向 竖排 横排 窄边距 常规 | 页眉 页脚 | 段中不分 与下段同页",
  审阅: "比较文档 批注 下一批注 回复批注 解决批注 删除批注 | 设置作者 字数统计",
  修订: "修订 | 上一修订 下一修订 | 接受 拒绝 全部接受 全部拒绝",
  校对: "检查文档 | 上个问题 下个问题 | 其他建议 应用建议 | 忽略 加入词典 清除标记",
  公式: "公式 编辑公式 | 上标 下标",
};
const iconsOnly = ["剪切","复制","粘贴","字号+","字号−","加粗","斜体","下划线","删除线","高亮","字色","居左","居中","居右","两端","项目符号","编号","行距","上标","下标"];
const questions = {
  字号: "请输入 1 到 400 之间的字号（磅）",
  裁剪图片:"按左、上、右、下输入裁剪百分比，例如 10, 0, 10, 0",
  题注:"为图片或表格添加题注，清空并确认即可删除",
  插入表格:"输入行数 × 列数，例如 3 × 4",
  自定编号:"输入编号模板，如 第%1章 或 %1.%2，百分号写作 %%",
  设置作者:"输入修订和批注的作者名",批注: "输入批注内容", 回复批注: "输入回复", 文本框: "输入文本框内容", 锚定框: "输入文本",
  脚注: "输入脚注内容", 尾注: "输入尾注内容",
  链接: "请输入完整网址", 公式: "例如 sqrt(x^2+1)/2", 编辑公式: "修改表达式后确认",
};
function ask(title, value = "") {
  const dialog = $("prompt");
  $("promptTitle").textContent = title;
  $("hint").textContent = questions[title];
  const payload = $("payload");
  payload.required = title !== "题注";
  payload.type = title === "字号" ? "number" : "text";
  payload.maxLength = title === "设置作者" ? 30 : 2048;
  if (title === "字号") Object.assign(payload, { min:"1", max:"400", step:"any" });
  payload.value = value;
  dialog.returnValue = "";
  dialog.showModal();
  if (payload.type === "text") payload.select();
  return new Promise(resolve => {
    dialog.onclose = () => resolve(dialog.returnValue === "ok" ? $("payload").value : null);
  });
}
async function action(name) {
  if (name === "1.5倍行距")name="1.5 倍行距";
  if (name === "页眉" || name === "页脚")
    return openBand(current, name).catch(error => notify(error.message));
  if (["复制", "剪切", "粘贴"].includes(name)) {
    if (!state || (reading && name !== "复制") || fileBusy) return;
    const owner = state;
    await clipboardAction(name, {
      read: () => owner.selected || null,
      valid: () => state === owner && !reading && !fileBusy && workspace.current === "text",
      cut: () => edit("erase"), paste: type, notify,
    });
    if (workspace.current === "text" && !home.visible) focusEditor();
    return;
  }
  if (name === "屏幕截图" || name === "嵌入对象" || name === "提取附件") {
    if (!state || fileBusy || reading) return;
    const owner = state;
    try {
      if (name === "提取附件") {
        const result = await call("extract");
        const url = URL.createObjectURL(new Blob([result.bytes],{type:"application/octet-stream"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = result.source;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
      const capture = name === "屏幕截图";
      const file = capture ? await captureFrame() : await new Promise(resolve => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".docx,.xlsx,.pptx,.odt,.ods,.odp,.pdf,.csv,.txt";
        input.onchange = () => resolve(input.files[0]);
        input.oncancel = () => resolve(null);
        input.click();
      });
      if (!file) return;
      if (!capture && file.size > 8*1024*1024) throw Error("请选择 8 MiB 以内的附件");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (reading || fileBusy || state !== owner || workspace.current !== "text") throw Error("编辑位置已变化，请重新插入");
      await edit(capture ? "image" : "attach", file.name, [current], bytes);
    } catch (error) { if (error.name !== "AbortError") notify(error.message); }
    finally { focusEditor(); }
    return;
  }
  if (name === "比较文档") {
    if (!state || fileBusy || reading) return;
    const owner = state;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".docx,.odt,.doc,.wps";
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        if (file.size > 64 * 1024 * 1024) throw Error("比较文档不能超过 64 MiB");
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (reading || fileBusy || state !== owner || workspace.current !== "text") throw Error("请重新选择要比较的文档");
        await call("compare", file.name.split(".").pop().toLowerCase(), [], bytes);
        await action("比较文本");
      } catch (error) { notify(error.message); }
      finally { await call("compare").catch(error => notify(error.message)); }
    };
    input.click();
    return;
  }
  if (formNames.has(name)) {
    if (!state || fileBusy || reading) return;
    const { generation, position } = state;
    try {
      await showWordForm(name,
        async selected => JSON.parse((await call("promptValue", name, [0, Date.now() - new Date().getTimezoneOffset() * 60000], selected)).source),
        async data => {
          if (reading || fileBusy || workspace.current !== "text") throw Error("文档暂时无法编辑");
          data.localMillis = Date.now() - new Date().getTimezoneOffset() * 60000;
          const next = await call("command", name, [current, generation, position[0], position[2]], JSON.stringify(data));
          apply(next);
        });
    } catch (error) { notify(error.message); }
    focusEditor();
    return;
  }
  if (name === "图片") return $("picture").click();
  if (name === "自动色") {
    await edit("color");
    focusEditor();
    return;
  }
  if (questions[name]) {
    try {
      const source = name === "插入表格" ? "3 × 3" : name === "编辑公式" ? (await call("formulaSource")).source :
        ["设置作者", "裁剪图片", "题注"].includes(name) ? (await call("promptValue", name)).source : "";
      const answer = await ask(name, source);
      if (answer !== null) {
        if (name === "公式" || name === "编辑公式") await edit(source ? "editFormula" : "formula", answer);
        else await command(name, answer);
      }
    } catch (error) { notify(error.message); }
  } else await command(name);
  focusEditor();
}
function tab(title) {
  for (const item of $("tabs").children) item.classList.toggle("active", item.textContent === title);
  const tools = $("ribbon");
  tools.replaceChildren();
  const items = ribbons[title].split(" ").filter(Boolean);
  const extra = extraTools.get(title);
  if (extra?.length) {
    if (items.length) items.push("|");
    items.push(...extra);
  }
  for (const name of items) {
    if (name === "|") {
      const sep = document.createElement("span");
      sep.className = "sep";
      tools.append(sep);
    } else if (name === "字体") {
      const fonts = fontPicker(value => { edit("family", value); focusEditor(); }, true);
      fonts.id = name;
      tools.append(fonts);
    } else if (name === "字色") {
      const control = document.createElement("label");
      control.className = "swatch";
      control.textContent = "字色";
      const picker = document.createElement("input");
      picker.type = "color";
      picker.id = name;
      picker.setAttribute("aria-label", "字体颜色");
      picker.onchange = () => { edit("color", picker.value.slice(1)); focusEditor(); };
      control.append(picker);
      tools.append(control);
    } else if (name === "样式" || name === "字号") {
      const select = document.createElement("select");
      select.setAttribute("aria-label", name);
      select.id = name;
      if (name === "样式") {
        select.add(new Option("段落样式", ""));
        for (const label of ["正文样式", "标题 1", "标题 2", "引用"]) select.add(new Option(label, label));
        select.add(new Option("管理样式…", "管理样式"));
        select.onchange = () => { if (select.value) action(select.value); select.value = ""; };
      } else {
        for (const pt of [6, 7.5, 8, 9, 10, 10.5, 11, 12, 13.5, 14, 15, 16, 16.5, 18, 20, 21, 22.5, 24, 27, 28, 30, 32, 36, 40, 42, 48, 54, 60, 72])
          select.add(new Option(pt + " pt", pt / .75));
        select.add(new Option("自定义…", "custom"));
        select.onchange = async () => {
          let px = +select.value;
          if (select.value === "custom") {
            select.value = String(state.size);
            const answer = await ask("字号", String(Math.round(state.size * 75) / 100));
            if (answer === null) { focusEditor(); return; }
            px = Number(answer) / .75;
          }
          await edit("size", "", [current, px]);
          focusEditor();
        };
      }
      tools.append(select);
    } else {
      const button = document.createElement("button");
      button.title = name;
      button.dataset.command = name;
      if (!iconsOnly.includes(name)) button.textContent = name;
      decorate(button, name === "图片" ? "image" : name);
      if (name === "显示/隐藏编辑标记") {
        button.textContent = "¶";
        button.setAttribute("aria-label", name);
        button.classList.add("letter");
      }
      commandHint(button, name);
      button.onclick = () => action(name);
      tools.append(button);
    }
  }
  tools.scrollLeft = 0;
  updateControls();
}
function updateControls() {
  if (!state) return;
  const active = { "显示/隐藏编辑标记": state.showAllMarks, 加粗: state.bold, 斜体: state.italic, 下划线: state.flags & 8,
    上标: state.superscript, 下标: state.subscript,
    删除线: state.flags & 16, 高亮: state.flags & 32, 修订: state.tracking };
  for (const button of $("ribbon").querySelectorAll("button")) {
    const name = button.dataset.command;
    if (name === "复制" || name === "剪切") button.disabled = !state.selected;
    if (name in active && button.getAttribute("aria-pressed") !== String(!!active[name]))
      button.setAttribute("aria-pressed", !!active[name]);
  }
  if (workspace.current === "text") {
    $("panel-undo").disabled = !state.canUndo || reading;
    $("panel-redo").disabled = !state.canRedo || reading;
  }
  if ($("字体")) syncFont($("字体"), state.family);
  if ($("字色")) {
    const rgb = state.flags >= 0x40000000 ? (state.flags >>> 6) & 0xffffff : 0x172033;
    $("字色").value = "#" + rgb.toString(16).padStart(6, "0");
  }
  if ($("字号")) {
    const select = $("字号"), size = String(state.size);
    if (![...select.options].some(o => o.value === size)) select.add(new Option((Math.round(+size * 7.5) / 10) + " pt", size));
    if (select.value !== size) select.value = size;
  }
}
// Keep command names intact, including spaces in labels such as 编辑 SmartArt.
const extraTools = new Map();
const formNames = new Set(["管理样式", "编号模板", "段落设置"]);
async function loadWordTools() {
  const groups = JSON.parse((await call("promptValue", "word.commands")).source);
  for (const [title, ...names] of groups) {
    ribbons[title] ??= "";
    extraTools.set(title, [...(extraTools.get(title) ?? []), ...names]);
    for (const name of names) formNames.add(name);
  }
  ribbons.开始 += " | 文本效果 字体修饰 中文字号 更改大小写 样式库 显示编辑标记 边框和底纹";
  for (const title of Object.keys(ribbons)) {
  const item = document.createElement("button");
  item.textContent = title;
  item.onclick = () => tab(title);
  $("tabs").append(item);
  }
  tab("开始");
}
$("mode").onclick = () => {
  bandInput?.blur();
  stopDrag();
  reading = !reading;
  if(reading){
    assistant.release();
    wordSources.revoke();
    workspace.revoke();
  }
  ime.readOnly = reading;
  $("mode").setAttribute("aria-pressed", reading);
  document.body.classList.toggle("reading", reading);
  workspace.redraw();
  assistant.update();
  collaboration.controls();
  updateControls();
  focusEditor();
};
function showSearch() {
  $("find").hidden = false;
  if (state?.selected && state.selected.length < 160) $("query").value = state.selected;
  $("query").select();
}
async function search(direction) {
  const query = $("query").value;
  if (!query || fileBusy || !state || (direction >= 2 && reading)) return;
  const started = navigation;
  try {
    const result = await call("find", query, [current, direction, Number(!$("match-case").checked), Number($("match-whole").checked)], $("replacement").value);
    $("found").textContent = result.message?.split("  ")[0] || "";
    if (direction < 2) result.message = "";
    apply(result, false, started === navigation);
  } catch (error) { notify(error.message); }
}
$("search").onclick = showSearch;
$("find").onsubmit = event => { event.preventDefault(); search(0); };
$("query").oninput = () => { $("found").textContent = ""; };
$("prev").onclick = () => search(1);
$("match-case").onchange = $("match-whole").onchange = $("query").oninput;
$("replace-one").onclick = () => search(3);
$("replace").onclick = () => search(2);
$("dismiss").onclick = () => { $("find").hidden = true; focusEditor(); };

function menu(open) {
  if (open) {
    const anchor = $("files").getBoundingClientRect();
    const top = anchor.bottom + 4;
    Object.assign($("fileMenu").style, { top:top + "px", left:Math.max(4, anchor.left) + "px",
      maxHeight:"calc(100dvh - " + (top + 8) + "px)" });
  }
  $("fileMenu").hidden = !open;
  $("files").setAttribute("aria-expanded", open);
}
$("files").onclick = () => menu($("fileMenu").hidden);
document.addEventListener("pointerdown", e => {
  if (!e.target.closest("#files,#fileMenu")) menu(false);
});
const maxFileBytes = 128 * 1024 * 1024;
async function replaceDocument(kind, file, ext = "", handle, data = "") {
  if (!state || fileBusy) return false;
  if (file && file.size > maxFileBytes) { notify("请选择不超过 128 MiB 的文件"); return false; }
  if (changed && !confirm("当前文档的更改尚未保存，继续打开会丢失这些更改。继续吗？")) return false;
  fileBusy = true;
  status();
  try {
    const next = await call(kind, ext, [], data);
    wordSources.revoke(true);
    if (workspace.current !== "text") workspace.show("text");
    assistant.release(true);
    $("formats").value = kind === "open" ? documentFormat(ext) : kind === "load" ? "wordlite" : "docx";
    $("formats").onchange();
    $("name").value = file ? documentName(file, ext) :
      kind === "new" ? "未命名文档" : "河岸街区观察笔记";
    workspace.setSample(kind === "example");
    wordLiteFile = kind === "load";
    if (next.source === "partial") {
      handle = undefined;
      if (!$("name").value.endsWith(" - 副本")) $("name").value += " - 副本";
      notify("部分图形或嵌入对象只能显示占位符，已作为副本打开，请保留原文件。");
    }
    workspace.bindWordFile(fileTarget(handle, file, ext));
    apply(next, true);
    return true;
  } catch (error) {
    notify("无法打开该文件。请检查文件格式，原文档仍然保留。");
    return false;
  } finally {
    fileBusy = false;
    status();
    focusEditor();
  }
}
async function openFile(file, handle) {
  if (!file) return;
  if (!state || fileBusy || workspace.busy) { notify("请稍等，准备就绪后再打开文件"); return false; }
  if (file.size > maxFileBytes) { notify("请选择不超过 128 MiB 的文件"); return false; }
  const dot = file.name.lastIndexOf(".");
  const hint = dot < 0 ? "" : file.name.slice(dot + 1).toLowerCase();
  // Determine the destination before asking to replace any unsaved editor.
  let data, ext, notice;
  fileBusy = true;
  status();
  try {
    data = new Uint8Array(await file.arrayBuffer());
    const info = await call("inspect", hint, [], data);
    ext = info.source;
    notice = info.message;
    if (!familyOf(ext)) throw new Error("unknown format");
  } catch {
    notify("无法确定文件的实际格式。请检查文件是否完整，或用原应用另存为支持的格式。");
    return false;
  } finally {
    fileBusy = false;
    status();
  }
  const family = familyOf(ext);
  const copy = !!notice || (ext !== hint && !(hint === "json" && ext === "wordlite"));
  if (copy) {
    const base = dot > 0 ? file.name.slice(0, dot) : file.name;
    file = { name: base + (documentFormat(ext) === ext ? " - 副本." : ".") + ext, size: file.size };
    handle = undefined;
  } else if (hint === "json") handle = undefined;
  if (workspace.current !== "text") document.activeElement.blur();
  const opened = family === "text"
    ? await replaceDocument(ext === "wordlite" ? "load" : "open", file, ext, handle, data)
    : await workspace.open(family, file, ext, handle, data);
  if (opened && copy) notify(notice || "文件内容为 " + ext.toUpperCase() + "，已作为副本打开");
  return opened;
}
function saveCurrent(as) {
  const mode = as ? "save-as" : "write";
  const original = !as && workspace.target;
  const lite = original ? original.ext === "wordlite" :
    !as && (wordLiteFile || state?.collaborationVersion !== savedCollaborationVersion);
  return save(lite ? "save" : "export", mode);
}
async function save(kind, mode = "download") {
  if (workspace.current !== "text") return workspace.download(undefined, mode);
  bandInput?.blur();
  if (bandCommit) await bandCommit;
  if (!state || fileBusy) return;
  fileBusy = true;
  status();
  const { generation, collaborationVersion } = state;
  try {
    const png = kind === "png";
    const original = mode === "write" && workspace.target;
    const format = original?.ext || $("formats").value;
    const source = kind === "save" || (!png && format === "wordlite");
    if (source) kind = "save";
    const extension = source ? ".wordlite" : png ? "-" + (current + 1) + ".png" : "." + format;
    const name = ($("name").value.trim() || "未命名文档") + extension;
    const plan = await destination(mode, original, name, source ? "wordlite" : format);
    if (plan.cancelled) { if (plan.message) notify(plan.message); return; }
    const result = png ? await session.render(current, generation, state.complete) : await call(kind, format);
    const content = source ? result.source : result.bytes;
    if (!content) throw new Error("页面已变化，请重试");
    const type = source ? "application/json" : png ? "image/png" : format === "docx" ? docx : "application/octet-stream";
    const { saved, target } = await deliver(plan, name, new Blob([content], { type }), notify, exportFile);
    if (plan.as && target) {
      workspace.bindWordFile(target);
      $("name").value = documentName(target.handle, target.ext);
      wordLiteFile = source;
    }
    if (saved && !png) {
      savedHistoryId = result.historyId;
      if (source || target) {
        if (source) wordLiteFile = true;
        savedCollaborationVersion = source ? result.collaborationVersion : collaborationVersion;
      }
      changed = state.historyId !== savedHistoryId || state.collaborationVersion !== savedCollaborationVersion;
      if (!target && !source && changed) notify("已请求下载正文。请在「协作」中下载协作稿以保留完整历史。");
    }
  } catch (error) { notify("保存失败，" + error.message); }
  finally { fileBusy = false; status(); focusEditor(); }
}
$("name").oninput = status;
$("name").onkeydown = e => { if (e.key === "Enter") focusEditor(); };
$("source").onchange = e => { home.open(e.target.files[0]); e.target.value = ""; };
$("picture").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || reading) return;
  if (file.size > 16 * 1024 * 1024) return notify("图片需小于 16 MiB");
  try {
    await edit("image", "", [current], new Uint8Array(await file.arrayBuffer()));
  } catch (error) { notify(error.message); }
  finally { focusEditor(); }
};
$("open").onclick = home.choose;
$("write").onclick = () => saveCurrent(false);
$("download").onclick = () => save("export");
$("fileMenu").onclick = event => {
  const kind = event.target.closest("[data-file]")?.dataset.file;
  menu(false);
  if (kind === "open") home.choose();
  else if (kind === "write" || kind === "save-as") saveCurrent(kind === "save-as");
  else if (kind === "pdf" || kind === "print") printDocument(kind === "print");
  else if (kind === "new" || kind === "example") {
    if (workspace.current === "text") replaceDocument(kind);
    else workspace.reset(kind === "new");
  }
  else if (kind) save(kind);
};
window.onbeforeunload = event => {
  if (workspace.anyDirty() || bandCommit || bandInput && bandInput.value !== bandInput.defaultValue) {
    event.preventDefault();
    event.returnValue = "";
  }
};
window.addEventListener("pagehide", () => assistant.release(true));
