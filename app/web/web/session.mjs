// The editor never runs the pager or rasterizer. A foreground layout worker
// answers viewport requests while a separate worker runs the forward pager.
// Only accepted commands are replayed. No Wasm pointer or font handle crosses
// the worker boundary, and typing never serializes a whole document.
class Channel {
  constructor(worker, progress, fail) {
    this.worker = worker;
    this.pending = new Map();
    this.next = 0;
    this.ready = new Promise(resolve => { this.connected = resolve; });
    worker.onmessage = ({ data }) => {
      if (data.ready) return this.connected();
      if (data.progress) return progress(data.progress);
      if (data.fatal) return fail(data.fatal);
      const task = this.pending.get(data.id);
      if (!task) return;
      this.pending.delete(data.id);
      if (data.error) task.reject(new Error(data.error));
      else task.resolve(data.value);
    };
    worker.onerror = event => fail(event.message || "无法加载排版程序");
  }

  async run(input) {
    await this.ready;
    if (this.closed) throw new Error("编辑会话已关闭");
    return new Promise((resolve, reject) => {
      const id = ++this.next;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...input, id });
    });
  }

  replay(input, accepted) {
    const expected = { generation: accepted.generation, position: accepted.position };
    this.ready.then(() => {
      if (!this.closed) this.worker.postMessage({ ...input, expected });
    });
  }

  close() {
    this.closed = true;
    this.connected();
    this.worker.terminate();
    for (const item of this.pending.values()) item.reject(new Error("编辑会话已关闭"));
    this.pending.clear();
  }
}

const read = new Set(["state", "export", "save", "formulaSource", "panelOpen", "panelSave"]);
const files = new Set(["open", "load", "new", "example"]);
const spawn = name => new Worker(new URL("./worker.mjs", import.meta.url), { type: "module", name });

// Each Wasm instance owns a private heap. Fetch the large immutable inputs
// once per tab. Blob clones can share their backing store without SAB/COOP.
async function loadAssets() {
  const names = ["app.wasm", "native.wasm", "resources.json", "NotoSansCJKsc-Regular.otf"];
  return new Map(await Promise.all(names.map(async name => {
    const url = new URL("./engine.web/" + name, import.meta.url);
    for (const cache of ["default", "no-store"]) {
      try {
        const response = await fetch(url, { cache });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const blob = await response.blob();
        if (!blob.size) throw new Error("空文件");
        return [url.href, blob];
      } catch (error) {
        if (cache === "no-store") throw new Error("资源加载失败 " + name + " " + error.message);
      }
    }
  })));
}

export class Session {
  constructor({ progress, complete, fail, warn, create = spawn }) {
    this.version = 0;
    this.finished = false;
    this.queue = Promise.resolve();
    this.complete = complete;
    this.warn = warn;
    const channel = name => new Channel(create(name), info => {
      if (info.generation === this.version && !this.finished) progress(info);
    }, message => {
      if (this.closed) return;
      this.close();
      fail(message);
    });
    this.editor = channel("word-edit");
    this.view = channel("word-viewport");
    this.pager = channel("word-pagination");
    if (create === spawn) loadAssets().then(assets => {
      if (!this.closed) for (const channel of [this.editor, this.view, this.pager])
        channel.worker.postMessage({ assets });
    }).catch(error => {
      if (this.closed) return;
      this.close();
      fail(error.message);
    });
  }

  close() {
    this.closed = true;
    clearTimeout(this.delay);
    for (const channel of [this.editor, this.view, this.pager]) channel.close();
  }

  // Coalesce revisions while a solve is running, including bursty IME input.
  // Worker messages retain order. Never enqueue a solve per keystroke.
  async paginate() {
    if (this.closed || this.running || this.finished) return;
    const version = this.version;
    this.running = true;
    try {
      const output = await this.pager.run({ kind: "paginate", args: [0, version] });
      if (version !== this.version || !output.complete) return;
      await this.complete(output);
      if (this.version === version) this.finished = true;
    } catch (error) {
      if (version === this.version && !this.closed) this.warn("分页失败，仍可编辑和下载。 " + error.message);
    } finally {
      this.running = false;
      if (this.version !== version) this.paginate();
    }
  }

  request(input) {
    // Preserve the order of click, cursor and keyboard events. Page paints
    // and full pagination never enter this queue.
    const result = this.queue.then(() => this.accept(input));
    this.queue = result.catch(() => {});
    return result;
  }

  async accept(input) {
    if (input.kind === "hit" || input.kind === "move") {
      const worker = this.finished ? this.pager : this.view;
      const result = await worker.run(input);
      input = { kind: "place", args: result.position };
    }
    const value = await this.editor.run(input);
    if (!read.has(input.kind)) {
      this.view.replay(input, value);
      this.pager.replay(input, value);
    }
    if (value.generation && value.generation !== this.version) {
      this.version = value.generation;
      this.finished = false;
      clearTimeout(this.delay);
      this.delay = setTimeout(() => this.paginate(), files.has(input.kind) || input.kind === "state" ? 0 : 120);
    }
    return value;
  }

  render(page, generation, exact) {
    return (exact ? this.pager : this.view).run({
      kind: "render", args: [page, generation, Number(!exact)]
    });
  }

  geometry(page, generation, exact) {
    return (exact ? this.pager : this.view).run({ kind: "geometry", args: [page, generation] });
  }

  async correction(page, offset, height, extent) {
    const { anchor } = await this.view.run({kind: "anchor", args: [page, offset, height, extent]});
    if (!anchor) return;
    const { scroll } = await this.pager.run({kind: "restore", args: [...anchor, height, extent]});
    return scroll;
  }
}
