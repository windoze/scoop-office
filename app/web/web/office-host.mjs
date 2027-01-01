import { captureFrame } from "./word-forms.mjs";
import { destination, deliver, fileTarget } from "./file-access.mjs";

// Optional browser integrations. Embedders can supply these operations or
// use the defaults. All temporary DOM belongs to this instance.
export function browserServices(canvas, signal, options) {
  const doc = canvas.ownerDocument;
  const create = tag => doc.createElement(tag);
  // Handles are scoped to the active document ID. An import with a matching
  // name (including a template or a replacement) cannot inherit a handle.
  const targets = new Map();
  let state, opening, saving;
  function changed(next) {
    state = next;
    if (!next.busy && opening && (!next.prompt || next.information)) {
      if (!next.information && next.id !== opening.id && next.name === opening.name)
        targets.set(next.kind, { id:next.id, target:opening.target });
      opening = undefined;
    }
    const known = targets.get(next.kind);
    // An incoming tab can still fail on its first frame. Keep the previous
    // tab's handle until the replacement has actually been presented.
    if (!next.busy && known && known.id !== next.id) targets.delete(next.kind);
  }
  function download(name, blob) {
    if (signal.aborted) return false;
    const link = create("a");
    const url = URL.createObjectURL(blob);
    link.download = name;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }
  function extension(name) {
    return name.split(".").pop().toLowerCase();
  }
  async function save(name, bytes) {
    const { kind, id } = state;
    const record = targets.get(kind);
    const original = record?.id === id && record.target.handle.name === name ? record.target : undefined;
    const requested = saving;
    saving = undefined;
    const plan = requested?.name === name ? requested.plan : await destination("write", original, name, extension(name));
    if (plan.cancelled || signal.aborted) return false;
    const result = await deliver(plan, name, new Blob([bytes]), () => {}, download);
    if (result.target && !requested?.exportOnly)
      targets.set(kind, { id, target:result.target });
    return result.saved;
  }
  async function pick(name, accept) {
    if (!name && accept === ".scoopcapture") return captureFrame();
    const types = accept.split(",");
    if (name) {
      const proposed = await chooseName(name, types);
      if (!proposed || options.save || signal.aborted) return proposed;
      const plan = await destination("save-as", undefined, proposed, extension(proposed));
      if (plan.cancelled || signal.aborted) return null;
      const selected = plan.target?.handle.name ?? proposed;
      const exportOnly = types.length === 1 && ![".wordlite", ".sheetlite", ".slidelite"].includes(types[0]);
      saving = { name:selected, plan, exportOnly };
      return selected;
    }
    if (globalThis.showOpenFilePicker) {
      try {
        const [handle] = await showOpenFilePicker({
          multiple:false, types:[{ description:"Scoop Office", accept:{ "application/octet-stream":types } }],
        });
        if (!handle || signal.aborted) return null;
        const file = await handle.getFile();
        const target = fileTarget(handle, file, extension(file.name));
        if (target && !options.save && types.includes(".docx") && types.includes(".xls"))
          opening = { id:state.id, name:file.name, target };
        return file;
      } catch (error) {
        if (error.name === "AbortError" || signal.aborted) return null;
        if (!["NotAllowedError", "SecurityError", "TypeError", "NotSupportedError"].includes(error.name))
          throw error;
      }
    }
    return new Promise(resolve => {
      const input = create("input");
      input.type = "file";
      input.accept = accept;
      const cancel = () => finish(null);
      function finish(file) {
        signal.removeEventListener("abort", cancel);
        input.remove();
        resolve(file);
      }
      input.onchange = () => finish(input.files[0]);
      input.oncancel = cancel;
      signal.addEventListener("abort", cancel, { once:true });
      input.click();
    });
  }
  function chooseName(name, types) {
    return new Promise(resolve => {
      const node = popup();
      node.setAttribute("aria-label", "另存为");
      const form = create("form");
      form.style.cssText = "padding:14px;display:grid;grid-template-columns:minmax(160px,1fr) auto;gap:12px";
      const label = create("strong");
      label.style.gridColumn = "1 / -1";
      label.textContent = "另存为";
      const input = create("input");
      input.setAttribute("aria-label", "文件名");
      input.value = name.replace(/\.[^.]+$/, "");
      input.required = true;
      const select = create("select");
      select.setAttribute("aria-label", "文件类型");
      for (const type of types) select.add(new Option(type, type));
      const ext = "." + extension(name);
      if (types.includes(ext)) select.value = ext;
      const cancel = create("button"), confirm = create("button");
      cancel.type = "button";
      cancel.textContent = "取消";
      cancel.style.justifySelf = "end";
      cancel.onclick = () => node.close();
      confirm.textContent = "保存";
      form.onsubmit = event => {
        event.preventDefault();
        const base = input.value.trim();
        if (!base || /[\\/]/.test(base)) return input.focus();
        node.close(base.endsWith(select.value) ? base : base + select.value);
      };
      node.onclose = () => resolve(node.returnValue || null);
      form.append(label, input, select, cancel, confirm);
      node.append(form);
      node.showModal();
      input.select();
    });
  }
  function popup() {
    const node = create("dialog");
    node.style.cssText = "background:Canvas;color:CanvasText;border:1px solid #8886;border-radius:8px;" +
      "box-shadow:0 6px 30px #0003;padding:5px;font:14px system-ui";
    doc.body.append(node);
    const remove = () => node.remove();
    signal.addEventListener("abort", remove, { once:true });
    node.addEventListener("close", () => {
      signal.removeEventListener("abort", remove);
      remove();
      if (!signal.aborted) canvas.focus({ preventScroll:true });
    }, { once:true });
    node.addEventListener("pointerdown", event => {
      const box = node.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) node.close();
    });
    return node;
  }
  function menu({x, y, items}) {
    return new Promise(resolve => {
      const node = popup();
      node.style.margin = "0";
      node.setAttribute("aria-label", "操作");
      const buttons = [];
      for (const [i, item] of items.entries()) {
        if (item.divider) node.append(create("hr"));
        const button = create("button");
        button.style.cssText = "display:block;text-align:left;width:100%;min-width:156px;" +
          "font:inherit;color:inherit;padding:5px 12px;border:none;border-radius:4px;background:none";
        button.textContent = item.label;
        button.disabled = !item.enabled;
        if (item.enabled) {
          button.onclick = () => node.close(String(i));
          button.onpointerenter = () => button.focus();
          button.onfocus = () => { button.style.background = "#4080d522"; };
          button.onblur = () => { button.style.background = "none"; };
          buttons.push(button);
        } else button.style.opacity = "0.5";
        node.append(button);
      }
      node.onkeydown = event => {
        const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        if (!step || !buttons.length) return;
        event.preventDefault();
        const index = buttons.indexOf(doc.activeElement);
        buttons[(index + buttons.length + step) % buttons.length].focus();
      };
      node.onclose = () => resolve(node.returnValue === "" ? -1 : Number(node.returnValue));
      node.showModal();
      const box = canvas.getBoundingClientRect();
      node.style.left = Math.max(0, Math.min(innerWidth - node.offsetWidth, box.left + x)) + "px";
      node.style.top = Math.max(0, Math.min(innerHeight - node.offsetHeight, box.top + y)) + "px";
    });
  }
  function print(bytes) {
    const url = URL.createObjectURL(new Blob([bytes], { type:"application/pdf" }));
    const dialog = popup();
    dialog.setAttribute("aria-label", "打印预览");
    const frame = create("iframe"), close = create("button"), open = create("a");
    frame.title = "打印预览";
    frame.style.cssText = "display:block;width:80vw;height:76vh;border:0;margin-top:6px";
    frame.src = url;
    close.textContent = "关闭";
    close.onclick = () => dialog.close();
    open.href = url;
    open.target = "_blank";
    open.rel = "noopener";
    open.style.margin = "0 12px";
    open.textContent = "在新标签页打开 PDF";
    dialog.append(close, open, frame);
    const release = () => {
      URL.revokeObjectURL(url);
      signal.removeEventListener("abort", release);
    };
    signal.addEventListener("abort", release, { once:true });
    dialog.onclose = release;
    dialog.showModal();
  }
  async function present(enter) {
    if (enter && doc.fullscreenElement !== canvas) await canvas.requestFullscreen?.();
    if (!enter && doc.fullscreenElement === canvas) await doc.exitFullscreen();
  }
  return {
    changed,
    cancelPick() { opening = saving = undefined; },
    get pick() { return options.pick ?? pick; },
    get save() { return options.save ?? save; },
    get print() { return options.print ?? print; },
    get menu() { return options.menu ?? menu; },
    get present() { return options.present ?? present; },
  };
}
