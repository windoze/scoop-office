// A port is scoped to one canvas. Each mount owns its Wasm heap, UI tree,
// services and listener lifetime. No application globals or document IDs.
import mount from "./office.web/app.mjs";
import { browserServices } from "./office-host.mjs";

const channel = Symbol.for("scoop.office");
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const empty = new Uint8Array();
const kinds = ["word", "sheet", "slides"];
const commands = ["text", "sheet", "slides"];
const limit = 128 * 1024 * 1024;

function kindIndex(kind) {
  const index = kinds.indexOf(kind);
  if (index < 0) throw new TypeError("Unknown editor kind: " + kind);
  return index;
}

async function contents(source) {
  if (source instanceof Blob) {
    if (source.size > limit) throw new RangeError("文件超过 128 MiB");
    source = await source.arrayBuffer();
  }
  if (source instanceof ArrayBuffer) source = new Uint8Array(source);
  if (!(source instanceof Uint8Array)) throw new TypeError("Expected File, Blob, ArrayBuffer or Uint8Array");
  if (source.length > limit) throw new RangeError("文件超过 128 MiB");
  return source;
}

/** Mount on an attached canvas with a non-zero CSS size. The returned
 * controller is the sole owner of the mount until destroy()/done. */
export async function mountOffice(canvas, options = {}) {
  if (!(canvas instanceof HTMLCanvasElement) || !canvas.isConnected)
    throw new TypeError("Attach an HTML canvas before mounting Office");
  if (!canvas.clientWidth || !canvas.clientHeight) throw new Error("Canvas has no layout size");
  if (canvas[channel]) throw new Error("Office is already mounted on this canvas");
  options.signal?.throwIfAborted();
  const life = new AbortController();
  const listeners = new Set();
  const { signal } = life;
  function report(error) {
    if (!options.onError) return console.error(error);
    // Host callbacks can fail or return rejected promises themselves.
    return Promise.resolve().then(() => options.onError(error)).catch(reason => console.error(reason));
  }
  let app, done, state, result, failure, fatal, filename, starting = true;
  let ready;
  const connected = new Promise(resolve => { ready = resolve; });
  const services = browserServices(canvas, signal, options);
  const port = {
    text: empty, data: empty, dispatch: null,
    receive(field, bytes) {
      if (signal.aborted) return;
      if (field === 10) { result = bytes; return; }
      if (field === 11) { failure = new Error(decoder.decode(bytes)); return; }
      if (field === 12) {
        fatal = new Error(decoder.decode(bytes));
        ready();
        if (!starting) later(() => {
          report(fatal);
          return destroy();
        });
        return;
      }
      if (field === 9) {
        const next = state = Object.freeze(JSON.parse(decoder.decode(bytes)));
        services.changed(next);
        ready();
        // Never re-enter Wasm from the middle of its render or IO callbacks.
        for (const fn of listeners) later(() => {
          if (listeners.has(fn)) return fn(next);
        });
        return;
      }
      if (field === 2) { filename = decoder.decode(bytes); return; }
      if (field === 4) {
        const name = filename;
        later(async () => {
          let saved = false;
          try {
            saved = await services.save(name, bytes) !== false;
          } finally {
            if (!signal.aborted) call(7, saved ? "1" : "0");
          }
        });
        return;
      }
      if (field === 3) { later(() => services.print(bytes)); return; }
      const text = decoder.decode(bytes);
      later(async () => {
        if (field === 1) {
          const [name, accept] = text.split("\n");
          let path = "", data;
          try {
            const file = await services.pick(name, accept);
            if (file && !name) data = await contents(file);
            path = name ? file || "" : file?.name || "";
          } finally {
            if (!path) services.cancelPick();
            if (!signal.aborted) call(3, path, data);
          }
        } else if (field === 5) await services.present(text === "enter");
        else if (field === 6) await options.onTitle?.(text);
        else if (field === 7) {
          let index = -1;
          try {
            index = await services.menu(JSON.parse(text));
          } finally {
            if (!signal.aborted) call(4, String(index));
          }
        } else if (field === 8) {
          await destroy();
          await options.onClose?.();
        }
      });
    },
  };
  function later(fn) {
    queueMicrotask(() => {
      if (!signal.aborted) Promise.resolve().then(() => !signal.aborted && fn()).catch(report);
    });
  }
  function call(kind, text = "", data = empty) {
    if (signal.aborted || !port.dispatch) throw new Error("编辑器已关闭");
    port.text = encoder.encode(text);
    port.data = data;
    failure = result = undefined;
    try {
      port.dispatch(kind);
      if (failure) throw failure;
      return result;
    } finally {
      port.text = port.data = empty;
      failure = result = undefined;
    }
  }
  function cleanup() {
    if (signal.aborted) return;
    options.signal?.removeEventListener("abort", destroy);
    life.abort();
    listeners.clear();
    if (canvas[channel] === port) delete canvas[channel];
  }
  function destroy() {
    if (!signal.aborted) app.close();
    return done;
  }
  function command(id) {
    if (state.busy) throw new Error("编辑器忙");
    if (state.prompt && id !== "yes" && id !== "no") throw new Error(state.prompt);
    call(1, id);
    return state;
  }
  function subscribe(fn) {
    if (signal.aborted) throw new Error("编辑器已关闭");
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  async function open(source, bytes) {
    const name = typeof source === "string" ? source : source.name;
    if (!name || /[\\/\0\n\r]/.test(name)) throw new TypeError("Expected a file name without a path");
    const data = await contents(typeof source === "string" ? bytes : source);
    if (state.busy || state.prompt) throw new Error(state.prompt || "编辑器忙");
    const before = state.id;
    call(2, name, data);
    if (state.busy) await new Promise((resolve, reject) => {
      const abort = () => reject(new DOMException("Editor closed", "AbortError"));
      signal.addEventListener("abort", abort, { once:true });
      const stop = subscribe(next => {
        if (next.busy) return;
        signal.removeEventListener("abort", abort);
        stop();
        resolve();
      });
    });
    if (state.information || (!state.prompt && before === state.id))
      throw new Error(state.prompt || "无法打开文件，请检查格式和内容");
    return state;
  }
  canvas.addEventListener("dragover", event => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  }, { signal });
  canvas.addEventListener("drop", event => {
    const file = event.dataTransfer?.files[0];
    if (!file || !/\.(docx?|odt|wps|wpt|xls[x]?|ods|et[t]?|ppt[x]?|odp|dps|dpt|wordlite|sheetlite|slidelite)$/i.test(file.name)) return;
    event.preventDefault();
    open(file).catch(report);
  }, { signal });
  canvas[channel] = port;
  if (options.onChange) subscribe(options.onChange);
  try {
    app = await mount({
      assets: options.assets, locateFile: options.locateFile,
      canvas, renderer: options.renderer ?? "auto",
      write(fd, bytes) { (fd === 1 ? console.log : console.error)(decoder.decode(bytes)); },
    });
    if (!app?.done) throw new Error("无法启动 Scoop UI (" + app + ")");
    done = app.done.then(code => fatal ? 1 : code);
    done.then(cleanup, cleanup);
    options.signal?.addEventListener("abort", destroy, { once:true });
    options.signal?.throwIfAborted();
    await Promise.race([connected, app.done.then(code => {
      if (starting) throw new Error("编辑器初始化中断 (" + code + ")");
    })]);
    options.signal?.throwIfAborted();
    if (fatal) throw fatal;
    starting = false;
    if (options.readOnly) call(6, "1");
    return Object.freeze({
      get state() { return state; },
      get renderer() { return app.renderer; },
      onChange: subscribe, done, destroy, open,
      newDocument: kind => command("new" + kindIndex(kind)),
      switchTo: kind => command(kind === "home" ? kind : commands[kindIndex(kind)]),
      setReadOnly(value) {
        call(6, value ? "1" : "0");
        return state;
      },
      confirm: accept => command(accept ? "yes" : "no"),
      save: () => command("save"),
      print: () => command("print"),
      export: (format = "") => call(5, format.toLowerCase()),
    });
  } catch (error) {
    try { app?.close?.(); } finally { cleanup(); }
    throw error;
  }
}
