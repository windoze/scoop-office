import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

// Exercise the shipped Wasm import, pagination, save and reload path using the
// same corpus as the native Word reference tests. Font sets can differ between
// hosts. Compare the reopened document with its own initial layout.
export async function checkWordDocx(run) {
  const files = new URL("../../../vendor/scoop-text/examples/word-lite/regression/fixtures/", import.meta.url);
  function read(bytes) {
    run("new");
    const state = run("open", "docx", [], bytes);
    const pages = run("paginate", "", [0,state.generation]);
    assert(pages.complete && pages.count > 0);
    const doc = JSON.parse(run("save").source);
    return {
      pages: pages.count,
      text: doc.text,
      paragraphs: doc.paragraphs.map(p => [p.style[3], p.style[5], p.listSource?.[1]]),
      numbers: doc.paragraphs.filter(p => p.listSource).map(p => p.listSource[2][p.listSource[1]].slice(0,5)),
      styles: doc.styles?.slice(1).map(entry => entry.slice(0,7)),
      pictures: doc.floats.filter(f => f[7]).map(f => [f[6],f[7].length,f.slice(12)]),
      objects: doc.objects?.length ?? 0,
    };
  }
  let count = 0;
  for (const group of ["Apache-POI/","Word-Lite/"]) {
    for (const file of await readdir(new URL(group, files))) {
      if (!file.endsWith(".docx")) continue;
      const first = read(await readFile(new URL(group + file, files)));
      const exported = run("export","docx").bytes;
      const last = read(exported);
      assert.deepEqual(last, first, file);
      count++;
    }
  }
  assert(count >= 10);
  run("new");
  run("type", "A");
  run("command", "分栏符");
  run("type", "B");
  run("command", "分页符");
  run("type", "C");
  const breaks = read(run("export","docx").bytes);
  assert.equal(breaks.text, "A\vB\fC");
  assert.equal(breaks.paragraphs.length, 1);
  await checkEditedDocx(run);
  console.log("Verified DOCX edits and in-place breaks, plus round trips on", count, "Word fixtures");
}

async function checkEditedDocx(run) {
  const manuscript = () => JSON.parse(run("save").source);
  function roundTrip() {
    const bytes = run("export", "docx").bytes;
    run("new");
    run("open", "docx", [], bytes);
    return manuscript();
  }
  function apply(title, id, values) {
    const form = JSON.parse(run("promptValue", title, [], id).source);
    const defaults = Object.fromEntries(form.fields.map(f => [f.key,f.value]));
    const { generation, position } = run("state");
    run("command", title, [0,generation,position[0],position[2]],
      JSON.stringify({ id, operation:"both", values:{ ...defaults, ...values } }));
  }
  run("new");
  run("type", "观察录");
  run("command", "全选");
  apply("管理样式", "+p", { name:"报告小节", parent:"Heading2", size:"15" });
  apply("管理样式", "+c", { name:"新术语", parent:"Emphasis", color:"#245671" });
  apply("编号模板", "2", { pattern:"  %1.%2.%3  ", start:"3", restart:"1", format:"upperRoman", suffix:"space" });
  const styled = roundTrip();
  const paragraph = styled.styles.find(entry => entry[1] === "报告小节");
  const character = styled.styles.find(entry => entry[1] === "新术语");
  assert.equal(paragraph[3], "Heading2");
  assert.equal(character[3], "Emphasis");
  assert.equal(styled.paragraphs[0].sourceStyle, paragraph[0]);
  assert.deepEqual(styled.characters[0].slice(0,3), [0,9,character[0]]);
  assert.deepEqual(styled.paragraphs[0].listSource[2][2].slice(0,5),
    [3,"upperRoman","  %1.%2.%3  ",1,"space"]);

  // An imported heading has a style ID. Moving the chapter under a sibling
  // must retain its style and export new outline levels for all descendants.
  run("new");
  run("type", "甲\n乙\n丙");
  for (const [start, level] of [[0,1],[4,1],[8,2]]) {
    run("place", "", [start,0,start,0]);
    run("command", "标题 " + level);
  }
  roundTrip();
  const move = [0,run("state").generation,4,0];
  run("goHeading", "inside", move);
  assert.throws(() => run("goHeading", "after", move));
  assert.deepEqual(roundTrip().paragraphs.map(p => p.style[5]), [1,2,3]);

  run("new");
  run("type", "原图");
  const image = await readFile(new URL("../../../packaging/icon.png", import.meta.url));
  run("image", "", [], image);
  run("command", "裁剪图片", [], "10,20,15.5,0");
  run("command", "题注", [], "图一 · 新景");
  const picture = roundTrip();
  assert.equal(picture.text, "原图\n图一 · 新景");
  assert.deepEqual(picture.floats[0].slice(-4), [10000,20000,15500,0]);
  assert.equal(picture.paragraphs[1].sourceStyle, "Caption");

  run("new");
  run("command", "插入表格", [], "2×3");
  run("type", "甲");
  run("command", "左侧插列");
  run("command", "上方插行");
  run("command", "题注", [], "表一");
  const table = roundTrip();
  assert.deepEqual(table.text.split("\n").slice(0,4), ["\t\t\t","\t甲\t\t","\t\t\t","表一"]);
  assert(table.paragraphs.slice(0,3).every(p => p.style[3]));
  assert.equal(table.paragraphs[3].sourceStyle, "Caption");
}
