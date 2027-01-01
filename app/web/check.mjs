import { checkWordTools } from "./tests/word-authoring.mjs";
// Run the linked Wasm GC editor, the native Skia renderer and the actual DOCX
// package using precisely the module paths that the public entry point loads.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkPaging, checkPageBodies } from "./tests/paging.mjs";
import { checkRevisionMedia } from "./tests/revision-media.mjs";
import { checkFormats } from "./tests/formats.mjs";
import { checkInk } from "./tests/ink.mjs";
import { checkText } from "./tests/text.mjs";
import { checkCollaboration } from "./tests/collaboration.mjs";
import { checkPartnerHistory } from "./tests/partner-history.mjs";
import { checkCalculate } from "./tests/calculate.mjs";

const root = pathToFileURL(resolve(process.argv[2], "index.html"));
const html = await readFile(root, "utf8");
const entry = html.match(/src="(\.\/releases\/[a-f0-9]{24}\/office\.mjs)"/);
assert(entry, "Missing versioned entry point");
const base = new URL(".", new URL(entry[1], root));
await checkCalculate(base);
const { startEngine } = await import(new URL("engine.mjs", base));
const engine = await startEngine();
const run = (kind, text = "", args = [], data = "") => engine.run({ kind, text, args, data });
function paginate(state) {
  const result = run("paginate", "", [0, state.generation]);
  assert(result.complete);
  return { ...state, count: result.count };
}
const open = data => paginate(run("open", "", [], data));
const select = () => run("command", "全选");
function render(state) {
  assert(state.count > 0);
  for (let page = 0; page < state.count; page++) {
    const { bytes } = run("render", "", [page, state.generation]);
    assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    assert.equal(view.getUint32(16), Math.trunc(state.width) * 2);
    assert.equal(view.getUint32(20), Math.trunc(state.height) * 2);
  }
}

try {
  const sample = paginate(run("state"));
  assert(sample.count >= 2);
  render(sample);
  run("hit", "", [0, 86, 93]);
  assert(run("geometry", "", [0, sample.generation]).caret);
  const title = run("find", "把街道还给步行的人");
  assert.equal(title.selected, "把街道还给步行的人");
  assert(run("geometry", "", [0, title.generation]).boxes.length);
  assert.equal(select().generation, sample.generation);
  const edited = run("type", "中文排版 Word Lite");
  assert(edited.canUndo);
  assert(!run("render", "", [0, sample.generation]).bytes);
  assert(run("command", "撤销").canRedo);
  assert.equal(run("command", "重做").chars, edited.chars);
  const saved = run("save").source;
  run("new");
  run("load", "", [], saved);
  assert.equal(select().selected, "中文排版 Word Lite");
  assert.throws(() => open(new Uint8Array([1, 2, 3])));
  assert.equal(select().selected, "中文排版 Word Lite");
  run("new");
  run("type", "公式 ");
  run("formula", "sqrt(x^2+1)/2");
  const formula = select().selected;
  assert(formula.includes("sqrt"));
  render(open(run("export").bytes));
  assert.equal(select().selected, formula);
  run("move", "DocumentEnd");
  run("command", "组件");
  const combined = select().selected;
  const editable = run("save").source;
  render(paginate(run("load", "", [], editable)));
  assert.equal(select().selected, combined);

  checkInk(run, paginate);
  checkWordTools(run);

  // The sample has a table after multibyte text. Typing immediately
  // before its first divider must leave the divider intact.
  const beforeTab = paginate(run("example"));
  const original = JSON.parse(run("save").source);
  const divider = original.text.indexOf("\t");
  assert(divider > 0);
  const offset = Buffer.byteLength(original.text.slice(0, divider));
  run("place", "", [offset, 0, offset, 0]);
  const afterTab = paginate(run("type", "\t"));
  assert.equal(afterTab.count, beforeTab.count);
  assert.deepEqual(JSON.parse(run("save").source).cellTabs, [offset]);
  const withTab = run("export", "docx").bytes;
  run("command", "撤销");
  assert.equal(JSON.parse(run("save").source).text, original.text);
  open(withTab);
  assert.deepEqual(JSON.parse(run("save").source).cellTabs, [offset]);

  const fixtures = new URL("../../vendor/scoop-text/examples/word-lite/regression/fixtures/", import.meta.url);
  let files = 0, pages = 0;
  for (const name of (await readdir(fixtures, {recursive:true})).sort()) {
    if (!name.endsWith(".docx")) continue;
    const original = open(await readFile(new URL(name, fixtures)));
    render(original);
    const text = select().selected;
    const reloaded = open(run("export").bytes);
    render(reloaded);
    assert.equal(reloaded.count, original.count, name);
    assert.equal(select().selected, text, name);
    files++;
    pages += original.count;
    console.log(name, original.count, "pages");
  }
  assert(files >= 10);
  console.log("Verified editing, failed-open recovery and DOCX round trips", {files, pages});
  await checkFormats(run,base);
  await checkRevisionMedia(run,base);
  await checkText(run,base);
  await checkCollaboration(run,base);
  await checkPartnerHistory(run,base);
  if (process.argv.includes("--all-pages")) await checkPageBodies(run);
} finally {
  engine.close();
  await engine.done;
}

await checkPaging(base);
