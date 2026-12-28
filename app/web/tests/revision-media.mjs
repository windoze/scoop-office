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
  assert(archive.length < total / 2, "同一图片不应随历史记录成倍增长");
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
