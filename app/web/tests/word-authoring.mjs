import assert from "node:assert/strict";

// Exercise the same wire format as the browser, including the exact original
// selection. A failed validation must not invalidate the next command.
export function checkWordTools(run) {
  const groups = JSON.parse(run("promptValue", "word.commands").source);
  assert(groups.find(([name]) => name === "字体").includes("文本效果"));
  assert(groups.find(([name]) => name === "引用").includes("交叉引用"));
  const form = (name, id = "") => JSON.parse(run("promptValue", name, [], id).source);
  function submit(name, values = {}, id = "", state = run("state")) {
    const model = form(name, id);
    const defaults = Object.fromEntries(model.fields.map(field => [field.key, field.value]));
    const { generation, position } = state;
    return run("command", name, [0, generation, position[0], position[2]], JSON.stringify({
      operation: "both", id: model.selected, values: {...defaults, ...values}, localMillis: 1709164800000,
    }));
  }
  const contents = () => JSON.parse(run("save").source).text;
  const roundTrip = () => run("open", "docx", [], run("export", "docx").bytes);
  run("new");
  run("type", "Test 123");
  const original = run("command", "全选");
  assert.equal(form("文本效果").presets.length, 15);
  submit("文本效果", {num:"oldStyle", set:"7"}, "13");
  assert.throws(() => submit("中文字号", {size:"12"}, "", original));
  const before = run("save").source;
  assert.throws(() => submit("中文字号", {size:"-1"}));
  assert.equal(before, run("save").source);
  roundTrip();
  run("command","全选");
  const effect = form("文本效果");
  assert.equal(effect.fields.find(item => item.key === "set").value, "7");
  assert.equal(effect.fields.find(item => item.key === "reflect").value, "1");
  submit("书签管理", {text:"AuthorTest"});
  run("move", "DocumentEnd");
  run("type", "\n");
  submit("交叉引用");
  assert.equal(contents(), "Test 123\nTest 123");
  run("type", " ");
  submit("日期和时间");
  assert.match(contents(), /2024-02-29/);
  run("type", "\n");
  submit("插入引文", {title:"Sample", author:"Tester", year:"2026"});
  run("type", "\n");
  submit("参考文献");
  roundTrip();
  assert(form("管理引文").choices.some(([,label]) => label.includes("Sample")));
  run("new");
  run("type", "重要");
  run("command", "全选");
  submit("中文版式", {arrange:"split"});
  roundTrip();
  assert.equal(contents(), "重要");
  run("command", "全选");
  assert.equal(form("中文版式").fields.find(item => item.key === "arrange").value, "split");
  run("move", "DocumentEnd");
  submit("空白页");
  assert.equal(contents(), "重要\f");
  assert.equal(run("paginate", "", [0, run("state").generation]).count, 2);
  run("new");
  const data = new TextEncoder().encode("contents");
  run("attach", "note.txt", [], data);
  roundTrip();
  assert.equal(run("extract").source, "note.txt");
  assert.deepEqual(run("extract").bytes, data);
  assert.throws(() => run("attach", "../note.txt", [], data));
  run("new");
  run("type", "A\nOther\nC");
  const compare = run("export", "docx").bytes;
  run("new");
  run("type", "A\nB\nC");
  run("compare", "docx", [], compare);
  submit("比较文本", {op:"all"});
  assert.equal(contents(), "A\nOther\nC");
  assert.match(form("原稿和终稿").hint, /B/);
  run("command", "撤销");
  assert.equal(contents(), "A\nB\nC");
  run("compare");
  console.log("Verified authoring forms, field results, inert attachments and comparison");
}
