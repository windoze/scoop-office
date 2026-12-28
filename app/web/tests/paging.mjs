import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
import { gunzipSync, inflateSync } from "node:zlib";

const documents = [["table", 299], ["mixed", 119]];
const fixture = async name => gunzipSync(await readFile(new URL("./fixtures/" + name + ".wordlite.gz", import.meta.url)));

export async function checkPaging(base) {
  const { Session } = await import(new URL("session.mjs", base));
  for (const [name, target] of documents) {
    const data = await fixture(name);
    const gate = new Int32Array(new SharedArrayBuffer(4));
    const first = Promise.withResolvers(), done = Promise.withResolvers();
    const snapshots = [];
    const session = new Session({
      create(name) {
        const worker = new Worker(new URL("./worker-host.mjs", import.meta.url), {
          name,
          workerData: { entry: new URL("worker.mjs", base).href, gate: gate.buffer }
        });
        const adapter = {
          postMessage: data => worker.postMessage(data),
          terminate: () => worker.terminate()
        };
        worker.on("message", data => adapter.onmessage({ data }));
        worker.on("error", error => adapter.onerror(error));
        return adapter;
      },
      progress(info) {
        snapshots.push(info);
        first.resolve(info);
      },
      complete: done.resolve,
      fail: message => { throw new Error(message); },
      warn: message => { throw new Error(message); }
    });
    try {
      const original = await session.request({ kind: "load", data });
      const { generation } = original;
      const prefix = await first.promise;
      assert.equal(prefix.generation, generation);
      assert(prefix.count > 0 && prefix.count < target);
      const front = await session.render(0, generation, false);
      assert(front.bytes.length && front.count < target);
      const remote = await session.render(target, generation, false);
      assert(remote.start > 0 && remote.start <= target && remote.end > target);
      const remoteBody = bodyDigest(remote.bytes);
      const cursor = await session.request({kind: "hit", args: [target, 160, 260, 0]});
      assert(cursor.position[2] > 0);
      const edited = await session.request({ kind: "type", text: "验收", args: [target] });
      assert.equal(edited.chars, original.chars + 2);
      assert.equal(edited.generation, generation + 1);
      assert(!(await session.render(target, generation, false)).bytes);
      const refreshed = await session.render(target, edited.generation, false, true);
      assert.equal(refreshed.pixels.length, refreshed.pixelWidth * refreshed.pixelHeight * 4);
      assert.equal(refreshed.caret.page, target);
      assert.deepEqual(refreshed.caret, (await session.geometry(target, edited.generation, false)).caret);
      const undo = await session.request({ kind: "command", text: "撤销" });
      assert.equal(undo.chars, original.chars);
      const redo = await session.request({ kind: "command", text: "重做" });
      assert.equal(redo.chars, edited.chars);
      assert.equal(snapshots.length, 1);

      Atomics.store(gate, 0, 1);
      Atomics.notify(gate, 0);
      const result = await done.promise;
      assert.equal(result.generation, redo.generation);
      assert(result.complete && result.count > target);
      const increments = snapshots.slice(1);
      assert(increments.length > 1);
      for (let i = 0; i < increments.length; i++) {
        assert.equal(increments[i].generation, redo.generation);
        if (i) assert(increments[i].count > increments[i - 1].count);
      }
      const final = await session.render(target, redo.generation, true);
      assert.notEqual(bodyDigest(final.bytes), remoteBody, "Edit did not change the target page");
      // Exclude only the dynamic page-count footer, as in bodyDigest().
      const full = await session.render(target, redo.generation, true, true);
      const body = frame => createHash("sha256").update(frame.pixels.subarray(
        0, frame.pixelWidth * (frame.pixelHeight - 84) * 4)).digest("hex");
      assert.equal(body(refreshed), body(full), "Edited viewport differs from final pagination");
      assert.deepEqual(refreshed.caret, full.caret);
      const position = await session.geometry(target, redo.generation, true);
      assert.equal(position.caret.page, target);
      console.log(name, result.count, "pages,", increments.length, "snapshots, seek and edit while pager paused");
    } finally {
      Atomics.store(gate, 0, 1);
      Atomics.notify(gate, 0);
      session.close();
    }
  }
}

// Compare non-interlaced PNG scanlines from the same renderer. The default
// footer rule sits 40 logical pixels from the bottom, followed by a dynamic
// page total. Exclude that strip with two pixels of padding at 2x resolution.
function bodyDigest(bytes) {
  assert(bytes?.length, "Missing page raster");
  const png = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt8(28), 0, "Expected a non-interlaced PNG");
  const height = png.readUInt32BE(20);
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const size = png.readUInt32BE(offset);
    if (png.toString("ascii", offset + 4, offset + 8) === "IDAT")
      chunks.push(png.subarray(offset + 8, offset + 8 + size));
    offset += size + 12;
  }
  const rows = inflateSync(Buffer.concat(chunks));
  assert(height > 84 && rows.length % height === 0);
  const end = (height - 84) * (rows.length / height);
  return createHash("sha256").update(rows.subarray(0, end)).digest("hex");
}

export async function checkPageBodies(run) {
  for (const [name] of documents) {
    const data = await fixture(name);
    const full = run("load", "", [], data).generation;
    const { count, complete } = run("paginate", "", [0, full]);
    assert(complete && count > 0);
    const expected = Array.from({ length: count }, (_, i) =>
      bodyDigest(run("render", "", [i, full]).bytes));
    const preview = run("load", "", [], data).generation;
    for (let i = 0; i < count; i++) {
      const page = run("render", "", [i, preview, 1]);
      assert.equal(bodyDigest(page.bytes), expected[i], name + " page " + (i + 1));
    }
    console.log(name, count, "preview bodies matched final pages");
  }
}
