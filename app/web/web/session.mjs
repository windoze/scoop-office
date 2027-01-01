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
      // Only panel imports have one consumer. Text imports are replayed by both pagers.
      const transfer = input.kind === "panelOpen" && input.data instanceof Uint8Array
        ? [input.data.buffer] : [];
      this.worker.postMessage({ ...input, id }, transfer);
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

export const screenCachePages = 12;
const read = new Set(["extract", "inspect", "state", "export", "save", "formulaSource", "promptValue", "headings", "panelOpen", "panelSave", "panelHistory", "sheetCalc", "pdf"]);
const spawn = name => new Worker(new URL("./worker.mjs", import.meta.url), { type: "module", name });

// Each Wasm instance owns a private heap. Fetch the large immutable inputs
// once per tab. Blob clones can share their backing store without SAB/COOP.
async function loadAssets() {
  const names = ["app.wasm", "native.wasm", "resources.json", "NotoSansCJKsc-Regular.otf", "DejaVuSans.ttf", "DejaVuSerif.ttf", "DejaVuSansMono.ttf"];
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
  constructor({ progress, complete, fail, warn, ink, readingPoint, presenceChanged, create = spawn }) {
    this.version = 0;
    this.finished = false;
    this.queue = Promise.resolve();
    this.complete = complete;
    this.ink = ink;
    this.readingPoint = readingPoint;
    this.presenceChanged = presenceChanged;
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
    for (const channel of [this.editor, this.view, this.pager]) channel.close();
  }

  // Once the last confirmed document exceeds two screen caches, prepare
  // viewport frames immediately instead of waiting one display interval.
  get preferViewport() { return this.pageCount > 2 * screenCachePages; }

  // Coalesce revisions while a solve is running, including bursty IME input.
  // Worker messages retain order. Never enqueue a solve per keystroke.
  async paginate() {
    if (this.closed || this.running || this.finished) return;
    const version = this.version;
    this.running = true;
    try {
      const output = await this.pager.run({ kind: "paginate", args: [0, version] });
      if (version !== this.version || !output.complete) return;
      this.pageCount = output.count;
      await this.complete(output);
      if (this.version === version) this.finished = true;
    } catch (error) {
      if (version === this.version && !this.closed) this.warn("分页失败，仍可编辑和下载。 " + error.message);
    } finally {
      this.running = false;
      if (this.version !== version) this.paginate();
    }
  }

  request(input, allowed) {
    // Preserve the order of click, cursor and keyboard events. Page paints
    // and full pagination never enter this queue.
    const result = this.queue.then(() =>
      allowed && !allowed() ? { source: '{"code":"Busy"}' } : this.accept(input));
    this.queue = result.catch(() => {});
    return result;
  }

  async accept(input) {
    if (input.kind === "hit" || input.kind === "move") {
      const worker = this.finished ? this.pager : this.view;
      // A first click after a distant jump can hit the authoritative pager
      // before the viewport worker has seen the page. Prepare it independently.
      if (this.finished && this.preferViewport && input.kind === "hit" && !input.args[3]) {
        this.view.run({kind:"prepareView", args:[input.args[0], this.version]}).catch(() => {});
      }
      const result = await worker.run(input);
      input = { kind: "place", args: result.position };
    }
    // Sample the visible line before the replica receives the edit. The
    // editor can accept the batch concurrently with this geometry query.
    const remote = input.kind === "author" && ["accept", "submit"].includes(input.text) ||
      input.kind === "collaboration" && input.text === "writer_call" &&
      JSON.parse(input.data).name === "doc_edit";
    const point = remote && this.readingPoint?.();
    const capture = point && !point.anchor && (this.finished ? this.pager : this.view)
      .run({ kind:"anchor", text:"remote", args:point.args }).catch(() => null);
    const value = await this.editor.run(input);
    if (point && value.generation && value.generation !== this.version) {
      const picked = point.anchor ? point : await capture;
      if (picked?.anchor) value.readingPoint = { ...point, anchor:picked.anchor, anchorVersion:picked.anchorVersion };
    }
    // Inspection never touches selection or the document. Replay all other
    // collaboration actions so both pagers retain the same working copies.
    if (input.kind === "collaboration" && !value.generation) return value;
    if(input.kind==="author"){
      const data=JSON.parse(value.source);
      if (data.cursorProjection) {
        const move = { kind:"author", text:"projectCursor", data:JSON.stringify(data.cursorProjection) };
        // Both queues receive only a scoped, resolved position. There is no
        // new raster generation and the local author's selection is unchanged.
        for (const channel of [this.view, this.pager])
          channel.run(move).catch(() => {});
        delete data.cursorProjection;
        value.source = JSON.stringify(data);
        this.presenceChanged?.();
      }
      if (!data.replay) return value;
      input = {kind:"author", text:"replay", args:[], data:JSON.stringify(data.replay)};
      delete data.replay;
      value.source = JSON.stringify(data);
    }
    if (!read.has(input.kind)) {
      this.view.replay(input, value);
      this.pager.replay(input, value);
    }
    if (value.generation && value.generation !== this.version) {
      // Serialize an optional local repaint after replay, before the forward
      // pass. A busy pager must never build up a backlog of strip requests.
      if (this.finished && !this.preferViewport && (input.kind === "type" || input.kind === "erase")) {
        const page = input.args?.[0] ?? 0;
        const show = this.ink?.(page, this.version, value);
        if (show) this.pager.run({kind:"ink", args:[page, value.generation]}).then(frame => {
          if (!this.closed && this.version === value.generation && frame.pixels) show(frame);
        }, () => {}); // A failed preview never interrupts authoritative pagination.
      }
      this.version = value.generation;
      this.finished = false;
      // Start work as soon as the edit has been replayed. While a pass is
      // active paginate() coalesces intervening keystrokes into its successor.
      this.paginate();
    }
    return value;
  }

  render(page, generation, exact, screen = false, withCaret = true) {
    return (exact ? this.pager : this.view).run({
      kind: "render", args: [page, generation, Number(!exact), Number(screen), Number(!withCaret)]
    });
  }

  geometry(page, generation, exact) {
    return (exact ? this.pager : this.view).run({ kind: "geometry", args: [page, generation] });
  }

  dropPosition(page, x, y, generation, exact) {
    return (exact ? this.pager : this.view).run({
      kind: "hit", text: "drop", args: [page, x, y, generation]
    });
  }

  async restoreReading(point, height, extent) {
    const { scroll } = await this.pager.run({kind:"restore", text:"remote",
      args:[...point.anchor, height, extent, Number(point.anchorVersion)]});
    return scroll;
  }

  async correction(page, offset, height, extent) {
    const { anchor } = await this.view.run({kind: "anchor", args: [page, offset, height, extent]});
    if (!anchor) return;
    const { scroll } = await this.pager.run({kind: "restore", args: [...anchor, height, extent]});
    return scroll;
  }
}
