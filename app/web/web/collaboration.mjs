// One working document is owned by the editing worker. This view keeps only
// presentation state and unpublished form inputs, including one note per author.
const $ = id => document.getElementById(id);
const personal = id => id === "a" || id === "b";
const initial = name => Array.from(name || "?")[0];
const hint = "协作稿保留版本和草稿。下载 DOCX 可分享正文。";
const inspecting = new Set(["state", "show", "cue"]);
const timestamp = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
});

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function displayTime(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? timestamp.format(time) : value || "";
}

function avatar(name, actor) {
  const el = node("span", initial(name), "co-icon");
  el.dataset.actor = actor;
  el.setAttribute("aria-hidden", "true");
  return el;
}

export function createCollaboration({ call, apply, save, editor, focus, updateAssistant, pauseSources, invite }) {
  const toggle = $("collab-open"), panel = $("collaboration");
  const note = $("co-note"), ref = $("co-ref"), status = $("co-status");
  const preview = $("co-preview"), resolution = $("co-resolution");
  const notes = new Map(), drafts = new Map();
  let repo, snapshot, loading = false, reading = false, refreshTimer, serial = 0;
  let previousLog, conflict, previewItem;

  function setStatus(text, error = false) {
    status.textContent = text || hint;
    status.classList.toggle("co-warning", error);
  }

  function controls() {
    const ctx = editor();
    const locked = ctx.busy || ctx.composing || loading;
    panel.inert = locked;
    toggle.disabled = locked;
    $("co-compose").hidden = ctx.reading;
    $("co-rename").hidden = ctx.reading;
    $("co-division").hidden = ctx.reading || !snapshot || snapshot.offline;
    $("co-return").disabled = !snapshot?.taken;
    for (const b of $("co-sources").children) b.disabled = ctx.reading;
    for (const b of $("co-remote").querySelectorAll("button")) b.hidden = ctx.reading || !!snapshot?.offline;
    $("co-discard").hidden = ctx.reading || !snapshot?.offline;
    $("co-offline").hidden = ctx.reading || !!snapshot?.offline;
    $("co-verify").disabled = !ref.value.trim();
    if (!snapshot) return;
    $("co-commit").hidden = $("co-all").hidden = $("co-cue").hidden = snapshot.offline;
    $("co-join").hidden = !snapshot.offline;
    $("co-join").textContent = snapshot.conflict ? "对照并合并" : "重新上线并提交";
    $("co-commit").disabled = !snapshot.authors.some(a => a.id === snapshot.active && a.pending > 0);
    $("co-all").disabled = !snapshot.authors.some(a => (a.published ?? a.pending) > 0);
    $("co-restore").disabled = ctx.reading || snapshot.offline || locked;
    $("co-cite").disabled = ctx.reading || snapshot.offline || locked;
    $("co-resolve").disabled = ctx.reading || locked;
  }

  function setAuthor(view) {
    if (snapshot && snapshot.active !== view.active) {
      notes.set(snapshot.active, { note: note.value, ref: ref.value });
      const form = notes.get(view.active);
      note.value = form?.note ?? "";
      ref.value = form?.ref ?? "";
      $("co-cue").open = !!ref.value;
    }
    snapshot = view;
    const badge = $("collab-avatar");
    badge.textContent = initial(view.name);
    badge.dataset.actor = view.active;
    $("collab-pill").hidden = !view.offline;
    toggle.title = "协作与版本历史 · " + view.name + (view.offline ? "（离线）" : "");
    document.body.classList.toggle("co-offline", view.offline);
    $("co-area-label").textContent = view.division || "当前段落分工";
    updateAssistant();
  }

  function render(view) {
    setAuthor(view);
    const sources = $("co-sources"), others = $("co-remote");
    sources.replaceChildren();
    others.replaceChildren();
    for (const { id, name, offline, pending } of view.authors) {
      const local = personal(id);
      const row = node(local ? "button" : "div", "", "co-row co-source");
      row.dataset.source = id;
      const label = node("span", "", "co-author");
      label.append(node("strong", name), node("small",
        offline ? "离线草稿" : pending ? "待提交 " + pending : "已同步"));
      row.append(avatar(name, id), label);
      if (local) {
        row.setAttribute("aria-pressed", id === view.active);
        row.title = id === view.active ? "正在以" + name + "的身份编辑" : "切换到" + name;
        row.onclick = () => {
          if (id !== view.active) perform("source", id);
          else focus();
        };
        sources.append(row);
      } else if (pending) {
        const b = node("button", "提交修改", "co-link");
        b.title = "保留" + name + "的署名，提交这位作者的修改";
        b.onclick = () => perform("commit", id);
        row.append(b);
        others.append(row);
      }
    }
    $("co-mode").textContent = view.offline ? "仅此视角可见" : "共同工作稿";
    $("co-hint").textContent = view.offline
      ? "可切换到另一位作者继续改共同稿。重新上线后，离线修改将一次提交。"
      : "切换署名后可继续编辑同一份正文。每位作者保留自己的光标。";
    const log = JSON.stringify(view.commits);
    if (!view.offline && !editor().reading && !view.authors.some(a => a.id === "ai" && a.pending)) {
      const row = node("div","","co-row co-source");
      const author = node("span","","co-author");
      const last = view.commits.find(c => c.actor === "ai");
      author.append(node("strong","AI 助手"),node("small", last ? "最近提交 " + last.id : "可以加入共同稿"));
      const join = node("button","协作编辑","co-link");
      join.id = "co-invite";
      join.onclick = () => invite();
      row.append(avatar("AI","ai"), author,join);
      others.append(row);
    }
    if (previousLog !== log) {
      previousLog = log;
      $("co-head").textContent = "最新 " + view.head;
      const list = $("co-history");
      list.replaceChildren();
      for (const item of view.commits) {
        const row = node("li"), b = node("button");
        b.dataset.commit = item.id;
        const top = node("span", "", "co-row");
        const title = node("strong", item.id + "　" + (item.name || "初稿"));
        top.append(title, node("time", displayTime(item.time)));
        const summary = item.note || (item.parent ? "修改文档" : "初始版本");
        b.append(top, node("span", summary, "co-summary"));
        if (item.cues?.length) b.append(node("small", "引用 " + item.cues.length + " 处"));
        b.title = "查看 " + item.id + " · " + summary;
        b.onclick = () => inspect("show", item.id);
        row.append(b);
        list.append(row);
      }
    }
    controls();
  }

  // The same repo ID and timestamp travel to the two layout replicas.
  function request(action, value = "", message = "", cue = "") {
    const owner = repo;
    const args = { value, note: message, cue, repo, time: new Date().toISOString() };
    return call("collaboration", action, [], JSON.stringify(args), () => {
      if (owner !== repo) return false;
      const ctx = editor();
      return inspecting.has(action) || (!ctx.reading && !ctx.busy && !ctx.composing && ctx.active);
    });
  }

  async function refresh() {
    clearTimeout(refreshTimer);
    const ticket = ++serial;
    try {
      const next = await request("state");
      if (ticket === serial) render(JSON.parse(next.source));
    } catch (error) {
      if (ticket === serial) setStatus(error.message, true);
    }
  }

  function changed(reset, content) {
    if (reset) {
      repo = "r" + crypto.randomUUID();
      snapshot = previousLog = conflict = previewItem = undefined;
      notes.clear();
      drafts.clear();
      note.value = ref.value = "";
      $("co-cue").open = false;
      document.body.classList.remove("co-offline");
      if (preview.open) preview.close();
      if (resolution.open) resolution.close();
      setStatus();
      refresh();
    } else if (content && (!panel.hidden || snapshot?.division)) {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refresh, 80);
    }
  }

  function show(open) {
    if (open && !$("assistant").hidden) $("ai-close").click();
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", open);
    if (open) refresh();
    else focus();
  }
  toggle.onclick = () => show(panel.hidden);
  $("co-close").onclick = () => show(false);
  $("co-top").onclick = () => {
    panel.querySelector(".co-scroll").scrollTop = 0;
    $("co-sources").querySelector("[aria-pressed=true]")?.focus({ preventScroll:true });
  };
  $("co-log").onclick = () => {
    $("co-history").parentElement.scrollIntoView({ block:"start" });
    $("co-history").querySelector("button")?.focus({ preventScroll:true });
  };
  panel.addEventListener("keydown", e => {
    if (e.key === "Escape" && !e.isComposing) {
      e.stopPropagation();
      show(false);
    }
  });
  async function handoff(action) {
    const owner = repo, actor = snapshot?.active;
    const response = await request(action);
    if (repo !== owner || snapshot?.active !== actor) return;
    const result = JSON.parse(response.source);
    if (!result.ok) throw Error(result.message || "请重新选择段落");
    await refresh();
    if (repo === owner) return result.message;
  }
  for (const action of ["take","return"]) $("co-" + action).onclick = async () => {
    try { setStatus(await handoff(action) || ""); }
    catch (error) { setStatus(error.message, true); }
  };
  $("co-save").onclick = save;
  $("co-rename").onclick = () => {
    const name = prompt("修改当前视角的署名，已提交的署名保持不变", snapshot.name)?.trim();
    if (name && name !== snapshot.name) perform("rename", name);
  };
  $("co-commit").onclick = () => perform("commit", snapshot.active);
  $("co-all").onclick = () => perform("all");
  $("co-offline").onclick = () => perform("offline");
  // Recheck the live side even after a previously reported conflict. Another
  // source may have edited it while this participant was considering a draft.
  $("co-join").onclick = () => perform("join");
  $("co-discard").onclick = () => {
    if (confirm("放弃这个视角的离线草稿，重新显示共同稿？")) perform("discard");
  };
  $("co-verify").onclick = () => inspect("cue", ref.value.trim());
  ref.oninput = controls;

  async function perform(action, value = "") {
    if (loading || !snapshot) return;
    const owner = repo;
    const withNote = ["all", "commit", "join", "resolve"].includes(action);
    loading = true;
    ++serial;
    clearTimeout(refreshTimer);
    controls();
    try {
      const leaving = action === "offline" || action === "source" &&
        (snapshot.offline || snapshot.authors.find(a => a.id === value)?.offline);
      if (leaving) pauseSources();
      const result = await request(action, value, withNote ? note.value.trim() : "",
        action === "commit" || action === "all" ? ref.value.trim() : "");
      if (owner !== repo) return;
      const next = JSON.parse(result.source);
      if (!result.generation) throw Error("请在可编辑的工作稿上重试。");
      // The editor remains authoritative for both caret and history. A commit
      // with no visible edit still advances its metadata save point.
      render(next);
      apply(result, false, ["source", "restore", "join", "resolve", "discard"].includes(action));
      setStatus(next.message, !next.ok);
      if (!next.ok) {
        if (next.conflict && action === "join") merge(next);
        if (resolution.open) $("co-resolution-status").textContent = next.message;
        if (preview.open) $("co-preview-status").textContent = next.message;
        return;
      }
      if (action === "restore") preview.close();
      if (action === "resolve") resolution.close();
      if (["resolve", "join", "discard"].includes(action)) drafts.delete(next.active);
      if (withNote || action === "discard") {
        note.value = ref.value = "";
        $("co-cue").open = false;
      }
      if (action === "source" && matchMedia("(max-width:880px)").matches) show(false);
      if (action === "source" || action === "restore") focus();
    } catch (error) {
      const out = preview.open ? $("co-preview-status") : resolution.open ? $("co-resolution-status") : null;
      if (out) out.textContent = error.message;
      else setStatus(error.message, true);
    } finally {
      loading = false;
      controls();
    }
  }

  // A version is always viewed outside the live editor. No caret, selection,
  // pending change or pagination state is overwritten by historical content.
  const text = $("co-text"), address = $("co-address"), compare = $("co-compare");
  const previewStatus = $("co-preview-status");
  async function inspect(action, value) {
    if (reading) return;
    const owner = repo;
    reading = true;
    try {
      const result = await request(action, value);
      if (repo !== owner) return;
      const data = JSON.parse(result.source);
      if (!data.ok) throw Error(data.message || "无法读取该版本。");
      const item = action === "show" ? data.commits.find(c => c.id === value) : undefined;
      previewItem = { item, text: data.preview, ref: data.ref || value, plain: data.plain !== false };
      const title = item ? item.id + " · " + (item.name || "初稿") : "引用预览";
      $("co-preview-title").textContent = title;
      $("co-description").textContent = item?.note || (item?.parent
        ? "本次修改基于 " + item.parent
        : item ? "初始版本" : "引用内容来自已提交的版本。");
      $("co-links").replaceChildren();
      for (const cue of item?.cues ?? []) {
        const link = node("button", "查看引用 · " + (cue.description || cue.ref), "co-link");
        link.title = cue.ref;
        link.onclick = () => inspect("cue", cue.ref);
        $("co-links").append(link);
      }
      $("co-restore").hidden = !item;
      compare.hidden = !item?.parent;
      compare.setAttribute("aria-pressed", false);
      compare.textContent = "对比上一版";
      showOriginal();
      if (!preview.open) preview.showModal();
    } catch (error) {
      if (preview.open) previewStatus.textContent = error.message;
      else setStatus(error.message, true);
    } finally { reading = false; }
  }

  function showOriginal() {
    address.value = previewItem.ref;
    text.textContent = previewItem.text || "（此版本没有正文）";
    previewStatus.textContent = previewItem.plain && previewItem.item && previewItem.text
      ? "只读 · 选中文字可引用片段" : "只读预览";
    text.scrollTop = 0;
  }

  document.addEventListener("selectionchange", () => {
    if (!preview.open || !previewItem?.item || !previewItem.plain || !previewItem.text ||
        compare.getAttribute("aria-pressed") === "true") return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (!text.contains(range.startContainer) || !text.contains(range.endContainer)) return;
    const before = document.createRange();
    before.selectNodeContents(text);
    before.setEnd(range.startContainer, range.startOffset);
    const utf8 = new TextEncoder();
    const from = utf8.encode(before.toString()).length;
    const to = from + utf8.encode(range.toString()).length;
    address.value = previewItem.ref.split("#")[0] + "#bytes=" + from + "," + to;
    previewStatus.textContent = "已选片段";
  });

  compare.onclick = async () => {
    if (compare.getAttribute("aria-pressed") === "true") {
      showOriginal();
      compare.setAttribute("aria-pressed", false);
      compare.textContent = "对比上一版";
      return;
    }
    const target = previewItem;
    compare.disabled = true;
    try {
      const prev = JSON.parse((await request("show", target.item.parent)).source);
      if (previewItem !== target || !preview.open) return;
      if (!prev.ok) throw Error(prev.message || "无法读取上一版。");
      address.value = target.ref;
      text.replaceChildren();
      const before = prev.preview, after = target.text;
      if (before === after) {
        text.textContent = after;
        previewStatus.textContent = "正文相同，版式等其他内容可能不同。";
      } else {
        for (const part of compareParagraphs(before, after)) {
          if (part.keep) text.append(part.keep);
          for (const key of ["del", "ins"]) {
            if (!part[key]) continue;
            const mark = node(key, part[key]);
            if (part.block) mark.className = "co-block";
            if (part[key] === "\n") {
              mark.className = "co-break";
              mark.title = key === "del" ? "删除空行" : "新增空行";
            }
            text.append(mark);
          }
        }
        text.querySelector("del, ins")?.scrollIntoView({ block: "center" });
        previewStatus.textContent = "对比 " + target.item.parent + " · 红色为原文，绿色为现文";
      }
      compare.setAttribute("aria-pressed", true);
      compare.textContent = "查看正文";
    } catch (error) { previewStatus.textContent = error.message; }
    finally { compare.disabled = false; }
  };

  $("co-copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      previewStatus.textContent = "地址已复制";
    } catch {
      address.select();
      previewStatus.textContent = "已选中地址，请使用系统复制快捷键。";
    }
  };
  $("co-preview-close").onclick = () => preview.close();
  $("co-cite").onclick = () => {
    ref.value = address.value;
    $("co-cue").open = true;
    preview.close();
    controls();
    note.focus();
  };
  $("co-restore").onclick = () => {
    if (!previewItem?.item) return;
    const id = previewItem.item.id;
    if (confirm("用 " + id + " 替换当前工作稿？这会覆盖未提交的内容，已有版本仍可查阅。"))
      perform("restore", id);
  };

  function merge(view) {
    conflict = view;
    $("co-base").value = view.base;
    $("co-current").value = view.current;
    $("co-draft").value = view.draft;
    const pending = drafts.get(view.active);
    const same = pending && pending.current === view.current && pending.draft === view.draft;
    $("co-merged").value = same ? pending.text : view.current;
    $("co-resolution-status").textContent = "";
    resolution.showModal();
    $("co-merged").focus();
  }
  $("co-merged").oninput = () => drafts.set(conflict.active, {
    current: conflict.current, draft: conflict.draft, text: $("co-merged").value,
  });
  $("co-conflict-close").onclick = $("co-later").onclick = () => resolution.close();
  $("co-resolve").onclick = () => {
    const merged = $("co-merged").value;
    if (merged === conflict.current &&
        !confirm("采用共同稿，放弃本次离线修改？")) return;
    perform("resolve", merged);
  };
  return {
    controls, changed, refresh, handoff,
    inspectVersion(id) { show(true); if (id) inspect("show",id); },
    close: () => { if (!panel.hidden) show(false); },
    get taken() { return snapshot?.taken || 0; },
    get division() { return snapshot?.division || ""; },
    get offline() { return !!snapshot?.offline; },
  };
}

// Align unchanged paragraphs first. A deleted blank line and a later edit
// should not paint every intervening paragraph as removed and reinserted.
export function compareParagraphs(before, after) {
  const parts = [];
  const keep = value => {
    if (!value) return;
    if (parts.at(-1)?.keep) parts.at(-1).keep += value;
    else parts.push({ keep:value });
  };
  const change = (old, next) => {
    const { prefix, removed, inserted, suffix } = changedText(old, next);
    if (removed.length > 36 && inserted.length > 36 && prefix.length + suffix.length < 8) {
      parts.push({ del:old, ins:next, block:true });
    } else {
      keep(prefix);
      if (removed || inserted) parts.push({ del:removed, ins:inserted });
      keep(suffix);
    }
    return parts;
  };
  // Bound the time, memory and number of spans for book-length documents.
  if (before.length + after.length > 524288) return change(before, after);
  const a = before.split(/(?<=\n)/), b = after.split(/(?<=\n)/);
  const width = b.length + 1, cells = (a.length + 1) * width;
  if (cells > 262144) return change(before, after);
  const lcs = new Uint16Array(cells);
  for (let i = a.length - 1; i >= 0; --i) {
    for (let j = b.length - 1; j >= 0; --j) {
      const p = i * width + j;
      lcs[p] = a[i] === b[j] ? 1 + lcs[p + width + 1] : Math.max(lcs[p + width], lcs[p + 1]);
    }
  }
  let i = 0, j = 0, from = 0, to = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      if (from < i || to < j) change(a.slice(from, i).join(""), b.slice(to, j).join(""));
      keep(a[i]);
      from = ++i;
      to = ++j;
    } else if (lcs[(i + 1) * width + j] >= lcs[i * width + j + 1]) ++i;
    else ++j;
  }
  return change(a.slice(from).join(""), b.slice(to).join(""));
}

function changedText(before, after) {
  let start = 0, left = before.length, right = after.length;
  while (start < left && start < right && before[start] === after[start]) ++start;
  if (/[\uD800-\uDBFF]/.test(before[start - 1])) --start;
  while (left > start && right > start && before[left - 1] === after[right - 1]) { --left; --right; }
  if (/[\uDC00-\uDFFF]/.test(before[left])) { ++left; ++right; }
  return {
    prefix: before.slice(0, start), removed: before.slice(start, left),
    inserted: after.slice(start, right), suffix: before.slice(left),
  };
}
