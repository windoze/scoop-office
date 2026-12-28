import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Change one note per revision while keeping a large image byte-identical.
// Check the embedded file rather than a thumbnail or a reconstructed image.
export async function checkRevisionMedia(run, base) {
  const { slideExample } = await import(new URL("slides.mjs", base));
  const media = await readFile(new URL("../../../packaging/icon.png", import.meta.url));
  const format = "slidelite", position = { page: 0 }, count = 12;
  const history = (action, args) => run("panelHistory", action, [],
    JSON.stringify({ format, position, ...args }));
  const model = { ...slideExample(true), position };
  const page = model.slides[0];
  page.shapes.push({
    x: 10, y: 10, width: 100, height: 100, kind: "picture",
    insertedImage: "data:image/png;base64," + media.toString("base64")
  });
  page.notes = "第 0 次";
  history("init", { repo: "media", model });
  let total = run("panelSave", "pptx", [], JSON.stringify(model)).bytes.length;
  for (let i = 1; i <= count; i++) {
    page.notes = "第 " + i + " 次";
    const actor = i % 2 ? "ai" : "local";
    history("record", { actor, summary: "更新备注", model });
    const commit = JSON.parse(history("all", {}).source);
    assert.equal(commit.head, "C" + i);
    total += run("panelSave", "pptx", [], JSON.stringify(model)).bytes.length;
  }
  const archive = run("panelSave", format, [], JSON.stringify(model)).bytes;
  // The current document carries the image. Older, distinct versions
  // should carry deltas. Their compression ratios vary by ZIP writer.
  const parts = workspaceParts(archive);
  for (let i = 0; i < count; i++) {
    assert(parts.has(`history/${i}.delta`), `Missing shared data for C${i}`);
    assert(!parts.has(`history/${i}.pptx`), `Duplicated package for C${i}`);
  }
  run("panelOpen", format, [], archive);
  history("init", { opened: true, repo: "media" });
  for (let i = 0; i <= count; i++) {
    const result = history("show", { value: "C" + i });
    const slide = JSON.parse(result.source).model.slides[0];
    assert.equal(slide.notes, "第 " + i + " 次");
    const image = result.media[slide.shapes[0].media];
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), media);
  }
  console.log("Verified revision media and notes", {
    revisions: count + 1, fullBytes: total, workspaceBytes: archive.length,
  });
  return archive;
}

// Read the central directory of this small ZIP fixture. An embedded file
// may itself contain a path string, so searching the payload is ambiguous.
function workspaceParts(archive) {
  const zip = Buffer.from(archive);
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert(end >= 0, "Missing ZIP directory");
  const count = zip.readUInt16LE(end + 10);
  const names = new Set();
  let offset = zip.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50);
    const length = zip.readUInt16LE(offset + 28);
    names.add(zip.toString("utf8", offset + 46, offset + 46 + length));
    offset += 46 + length + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  return names;
}
