import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Exercise real commands through the visible ribbon. Inspect the downloaded
// manuscript so a change to just a toolbar highlight cannot pass.
async function manuscript(page, url) {
  await page.goto(url);
  await page.click('[data-new="text"]');
  await page.waitForFunction(() => document.querySelector("#name").value === "未命名文档" &&
    document.querySelector("#paper .sheet canvas")?.width);
  const button = name => page.locator(`#ribbon [data-command="${name}"]`);
  const tab = title => page.locator("#tabs").getByText(title, { exact:true }).click();
  const select = async () => {
    await page.locator("#ime").focus();
    await page.keyboard.press("Control+a");
    await page.locator("#selected-count").waitFor();
  };
  async function act(name, value) {
    const control = button(name);
    assert.equal(await control.count(), 1, "Missing command " + name);
    assert(await control.isEnabled(), "Disabled command " + name);
    await control.click();
    if (name === "页眉" || name === "页脚") {
      const input = page.locator(`#paper .page-band[aria-label="${name}"]:focus`);
      await input.waitFor();
      if (value != null) {
        await input.fill(value);
        await page.keyboard.press("Enter");
      }
      return;
    }
    if (value != null) {
      await page.fill("#payload", value);
      await page.click('#prompt button[value="ok"]');
    }
  }
  const failure = page.locator("#toast").filter({hasText:/保存失败|编辑会话已关闭/});
  const saveError = failure.waitFor().then(async () => { throw Error(await failure.textContent()); });
  async function saved() {
    const ready = page.waitForEvent("download");
    await page.click("#files");
    await page.click('[data-file="save"]');
    const file = await Promise.race([ready, saveError]);
    assert(file.suggestedFilename().endsWith(".wordlite"));
    const doc = JSON.parse(await readFile(await file.path(), "utf8"));
    await file.delete();
    return doc;
  }
  return { tab, act, saved, select, button };
}

export async function wordRibbon(page, url) {
  const { tab, act, saved, select, button } = await manuscript(page, url);
  const marks = button("显示/隐藏编辑标记");
  assert.equal(await marks.innerText(), "¶");
  await marks.click();
  await page.locator('#ribbon [data-command="显示/隐藏编辑标记"][aria-pressed="true"]').waitFor();
  await tab("段落");
  assert.equal(await marks.getAttribute("aria-pressed"), "true");
  await page.locator("#ime").focus();
  await page.keyboard.press("Control+Shift+8");
  await page.locator('#ribbon [data-command="显示/隐藏编辑标记"][aria-pressed="false"]').waitFor();
  assert(await page.locator("#panel-undo").isDisabled());
  await tab("插入");
  assert.equal(await button("编辑 SmartArt").count(), 1);
  assert.equal(await button("SmartArt").count(), 1);
  await tab("开始");
  await page.locator("#ime").focus();
  const text = "河岸观察";
  await page.keyboard.insertText(text);
  await select();
  // A denied write must not delete the selected text. The permission
  // prompt can also resolve after the user has moved their caret.
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("denied"));
  });
  await act("剪切");
  await page.locator("#toast").filter({hasText:"浏览器无法访问剪贴板"}).waitFor();
  assert.equal((await saved()).text, text);
  await select();
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => new Promise(resolve => { window.finishCopy = resolve; });
  });
  await act("剪切");
  await page.focus("#ime");
  await page.keyboard.press("ArrowRight");
  await page.locator("#selected-count").waitFor({state:"hidden"});
  await page.evaluate(() => {
    delete navigator.clipboard.writeText;
    window.finishCopy();
    delete window.finishCopy;
  });
  await page.locator("#toast").filter({hasText:"选区或文档已改变"}).waitFor();
  assert.equal((await saved()).text, text);
  await select();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await act("复制");
  await page.waitForFunction(async value => await navigator.clipboard.readText() === value, text);
  await act("剪切");
  await page.waitForFunction(() => document.getElementById("chars").textContent.trim().startsWith("0 "));
  assert.equal((await saved()).text, "");
  await act("粘贴");
  await page.waitForFunction(() => !document.getElementById("panel-undo").disabled &&
    document.getElementById("chars").textContent.trim().startsWith("4 "));
  assert.equal((await saved()).text, text);
  const check = async (name, predicate, answer) => {
    await act(name, answer);
    const doc = await saved();
    assert(predicate(doc), "Manuscript did not reflect " + name);
    return doc;
  };
  const character = d => d.runs[0][2];
  const paragraph = d => d.paragraphs[0];
  await act("全选");
  await page.locator("#selected-count").waitFor();
  const initial = await saved();
  const size = character(initial)[0];
  await check("字号+", d => character(d)[0] > size);
  await check("字号−", d => character(d)[0] === size);
  await check("加粗", d => character(d)[1] > character(initial)[1]);
  await check("斜体", d => character(d)[2]);
  for (const [name, mask] of [["下划线",8], ["删除线",16], ["高亮",32]])
    await check(name, d => character(d)[3] & mask);
  await page.fill("#字色", "#25aa94");
  const ink = character(await saved())[3];
  assert.equal((ink >>> 6) & 0xffffff, 0x25aa94);
  assert.equal(ink & 56, 56, "changing colour must preserve underline, strikethrough and highlight");
  await check("自动色", d => character(d)[3] === 56);
  await page.selectOption("#字号", "custom");
  await page.fill("#payload", "18.75");
  await page.click('#prompt button[value="ok"]');
  assert.equal(character(await saved())[0], 25);
  await page.selectOption("#字号", String(size));
  await tab("样式");
  await act("格式刷");
  await check("清除格式", d => !character(d)[2]);
  await check("应用格式", d => character(d)[2]);
  await check("标题", d => character(d)[0] > size);
  await check("正文", d => character(d)[0] === size);
  await check("上标", d => character(d)[4] > 0);
  await check("下标", d => character(d)[4] < 0);
  await check("下标", d => character(d)[4] === 0 && character(d)[0] === size);
  await act("清除格式");
  await tab("段落");
  for (const [name, line] of [["单倍行距",1],["1.5倍行距",1.5],["双倍行距",2]])
    await check(name, d => paragraph(d).spacing[5] === line);
  await check("段前距", d => paragraph(d).spacing[0] > 0);
  await check("段距", d => paragraph(d).spacing[1] !== paragraph(initial).spacing[1]);
  await check("分散", d => paragraph(d).style[0] === 4);
  await tab("开始");
  for (const [name, alignment] of [["居中",2],["居右",1],["两端",3],["居左",0]])
    await check(name, d => paragraph(d).style[0] === alignment);
  await check("缩进+", d => paragraph(d).spacing[2] > 0);
  await check("缩进−", d => paragraph(d).spacing[2] === 0);
  await check("项目符号", d => paragraph(d).style[2] === 1);
  await check("编号", d => paragraph(d).style[2] === 2);
  for (const label of ["标题 1", "标题 2", "引用", "正文样式"]) {
    await page.locator("#样式").selectOption(label);
    assert.equal(paragraph(await saved()).styleName, label === "正文样式" ? "正文" : label);
  }
  await tab("样式");
  await check("自定编号", d => paragraph(d).numbering[2] === "第%1节", "第%1节");
  await check("多级编号", d => !paragraph(d).numbering?.[2]);
  await check("降级", d => paragraph(d).numbering[0] === 1);
  await check("升级", d => !paragraph(d).numbering?.[0]);
  await check("重新编号", d => paragraph(d).numbering[1]);
  await check("继续编号", d => paragraph(d).numbering[3]);
  await tab("布局");
  await check("双栏", d => paragraph(d).flow[4] === 2);
  await check("单栏", d => paragraph(d).flow[4] === 1);
  await check("竖排", d => paragraph(d).flow[5] !== 0);
  await check("横排", d => paragraph(d).flow[5] === 0);
  await check("段中不分", d => paragraph(d).flow[1]);
  await check("与下段同页", d => paragraph(d).flow[0]);
  await check("横向", d => d.paper[0] > d.paper[1]);
  await check("纵向", d => d.paper[0] < d.paper[1]);
  await check("窄边距", d => d.paper[2] < initial.paper[2]);
  await check("常规", d => d.paper[2] === initial.paper[2]);
  await check("页眉", d => d.paper.includes("河岸页眉"), "河岸页眉");
  await check("页脚", d => d.paper.includes("河岸页脚"), "河岸页脚");
  for (const key of ["页眉", "页脚"]) {
    await act(key);
    const input = page.locator("#paper .page-band");
    assert.equal(await input.inputValue(), "河岸" + key);
    assert(await input.evaluate(el => el.getBoundingClientRect().top >=
      document.getElementById("viewport").getBoundingClientRect().top &&
      el.getBoundingClientRect().bottom <= document.getElementById("viewport").getBoundingClientRect().bottom));
    await page.keyboard.insertText("取消这次编辑");
    await page.keyboard.press("Escape");
    assert((await saved()).paper.includes("河岸" + key));
    await check(key, d => !d.paper.includes("河岸" + key), "");
  }
  await tab("插入");
  await check("表格", d => paragraph(d).style[3]);
  await check("表头", d => paragraph(d).style[4]);
  await check("表格", d => !paragraph(d).style[3]);
  await check("分页符", d => d.text.includes("\f") && paragraph(d).flow[3] === 0);
  await page.click("#panel-undo");
  await check("分栏符", d => d.text.includes("\v") && paragraph(d).flow[3] === 0);
  await page.click("#panel-undo");
  await check("文本框", d => d.floats.some(f => f[5] === "现场"), "现场");
  await check("锚定框", d => d.floats.some(f => f[5] === "随文"), "随文");
  await select();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await check("目录", d => !d.paper[7] && d.text === "河岸\n目录\n\n观察");
  await page.focus("#ime");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.insertText("目次");
  assert.equal((await saved()).text, "河岸\n目次\n\n观察");
  await check("更新目录", d => d.text === "河岸\n目次\n\n观察");
  for (let i = 0; i < 3; i++) await page.click("#panel-undo");
  assert.equal((await saved()).text, text);
  await select();
  await check("书签", d => d.notes.some(n => n[1] > n[0] && n[3] === text));
  await check("链接", d => d.notes.some(n => n[3] === "https://example.org/"), "https://example.org/");
  await check("移除链接", d => !d.notes.some(n => n[3] === "https://example.org/"));
  await check("脚注", d => d.notes.some(n => n[2] === 3 && n[3] === "脚注原文"), "脚注原文");
  await check("尾注", d => d.notes.some(n => n[2] === 4 && n[3] === "尾注原文"), "尾注原文");
  await tab("审阅");
  await act("设置作者", "观察者");
  await check("批注", d => d.noteAuthors.includes("观察者") && d.notes.some(n => n[3] === "复核"), "复核");
  await act("下一批注");
  await check("回复批注", d => JSON.stringify(d.notes).includes("已核对"), "已核对");
  await act("解决批注");
  await check("删除批注", d => !d.notes.some(n => n[2] === 0));
  await act("字数统计");
  await page.locator("#toast").filter({hasText:"字符"}).waitFor();
  await tab("样式");
  await select();
  const dialog = page.locator("#word-form");
  const choose = async (title, id) => {
    await act(title);
    await dialog.locator("form > select").selectOption(id);
    await dialog.locator("footer:not([inert])").waitFor();
  };
  const field = name => dialog.locator('[name="' + name + '"]');
  const saveForm = async (operation, expectedError) => {
    await dialog.locator('button[value="' + operation + '"]').click();
    await page.waitForFunction(() => !document.querySelector("#word-form[open]") ||
      document.querySelector("#word-form output").textContent);
    const error = (await dialog.locator("output").allTextContents()).join("");
    if (expectedError) assert.match(error, expectedError);
    else assert.equal(error, "");
  };
  await tab("段落");
  await act("段落设置");
  await field("special").selectOption("first");
  await field("by").fill("2 字符");
  await field("lineRule").selectOption("oneHalf");
  assert.equal(await field("line").inputValue(), "1.5");
  assert.equal(await field("line").isDisabled(), true);
  await field("before").fill("9");
  await field("after").fill("9");
  await field("mirror").check();
  await dialog.getByRole("tab",{name:"换行和分页"}).click();
  await field("keepNext").check();
  await dialog.getByRole("tab",{name:"中文版式"}).click();
  await field("digits").check();
  await dialog.getByRole("tab",{name:"制表位"}).click();
  await field("tabs").fill("72, 36");
  await saveForm("both", /从小到大/);
  await field("tabs").fill("36, 72");
  await saveForm("both");
  const formatted = paragraph(await saved());
  assert.equal(formatted.firstLineChars,2);
  assert.equal(formatted.mirrorIndents,true);
  assert.deepEqual(formatted.spacing.slice(0,2),[12,12]);
  assert.equal(formatted.spacing[5],1.5);
  await tab("开始");
  await act("段落设置");
  assert.equal(await field("by").inputValue(),"2 字符");
  await field("by").fill("3");
  await dialog.locator('button[value="cancel"]').click();
  assert.equal(paragraph(await saved()).firstLineChars,2);
  await page.focus("#ime");
  await page.keyboard.press("Control+z");
  assert.equal(paragraph(await saved()).firstLineChars,undefined);
  await tab("样式");
  await select();
  await choose("管理样式", "+p");
  await field("name").fill("报告小节");
  await field("parent").selectOption("Heading2");
  await field("size").fill("18");
  await saveForm("both");
  const afterStyle = await saved();
  const section = afterStyle.styles.find(entry => entry[1] === "报告小节");
  assert.equal(section[3], "Heading2");
  assert.equal(paragraph(afterStyle).sourceStyle, section[0]);
  assert.equal(character(afterStyle)[0], 24);
  await choose("管理样式", "+c");
  await field("name").fill("新术语");
  await field("parent").selectOption("Emphasis");
  await field("color").fill("245#671");
  await saveForm("both", /六位 RGB/);
  await field("color").fill("#245671");
  await saveForm("both");
  const styled = await saved();
  const term = styled.styles.find(entry => entry[1] === "新术语");
  assert.equal(styled.characters[0][2], term[0]);
  assert.equal(character(styled)[2], true);
  await choose("管理样式", term[0]);
  assert.deepEqual(await dialog.locator('button[type="submit"]').evaluateAll(buttons =>
    buttons.map(button => button.value)), ["both"]);
  await field("name").fill("取消这次编辑");
  await saveForm("cancel");
  assert((await saved()).styles.some(entry => entry[0] === term[0] && entry[1] === "新术语"));
  await choose("管理样式", "Strong");
  await saveForm("apply");
  assert.equal((await saved()).characters[0][2], "Strong");
  await choose("管理样式", term[0]);
  await saveForm("apply");
  assert.equal((await saved()).characters[0][2], term[0]);
  await choose("管理样式", term[0]);
  await field("name").fill("术语");
  await saveForm("save");
  assert((await saved()).styles.some(entry => entry[0] === term[0] && entry[1] === "术语"));
  await choose("管理样式", term[0]);
  await saveForm("delete");
  assert.equal((await saved()).characters[0][2], "Emphasis");
  await choose("编号模板", "2");
  await field("format").selectOption("upperRoman");
  await field("pattern").fill("  %1.%2.%3  ");
  await field("restart").selectOption("1");
  await field("start").fill("4");
  await field("suffix").selectOption("space");
  await saveForm("both");
  const source = paragraph(await saved()).listSource;
  assert.equal(source[1], 2);
  assert.equal(source[2].length, 9);
  assert.deepEqual(source[2][2].slice(0,5), [4,"upperRoman","  %1.%2.%3  ",1,"space"]);
  console.log("Word ribbon verified formatting, named styles, list templates, layout, references and comments");
}

export async function wordPageBands(page, url) {
  const { saved, select } = await manuscript(page, url);
  const sheet = page.locator('#paper .sheet[data-page="0"]');
  const input = sheet.locator(".page-band");
  await page.focus("#ime");
  await page.keyboard.insertText("正文不变");
  await select();
  const original = await saved();
  await page.click("#whole-page");
  const point = async y => {
    const box = await sheet.boundingBox();
    return { x:box.width * .3, y:box.height * y };
  };
  await sheet.click({position:await point(.03)});
  assert.equal(await input.count(), 0);
  await sheet.dblclick({position:await point(.03)});
  await sheet.locator('.page-band[aria-label="页眉"]:focus').waitFor();
  await page.keyboard.insertText("观察记录");
  await page.keyboard.press("Enter");
  await page.locator("#ime:focus").waitFor();
  await page.locator("#selected-count").waitFor();
  const header = await saved();
  assert.equal(header.text, original.text);
  assert.equal(header.paper[5], "观察记录");
  await sheet.dblclick({position:await point(.97)});
  await sheet.locator('.page-band[aria-label="页脚"]:focus').waitFor();
  await page.keyboard.insertText("第 {PAGE} 页");
  await sheet.dblclick({position:await point(.3)});
  assert.equal(await input.count(), 0);
  const footer = await saved();
  assert.equal(footer.text, original.text);
  assert.equal(footer.paper[5], "观察记录");
  assert.equal(footer.paper[6], "第 {PAGE} 页");
  await page.click("#panel-undo");
  assert.deepEqual((await saved()).paper, header.paper);
  await page.click("#panel-redo");
  assert.deepEqual((await saved()).paper, footer.paper);
  await sheet.dblclick({position:await point(.97)});
  assert.equal(await input.inputValue(), "第 {PAGE} 页");
  await input.selectText();
  await page.keyboard.press("Backspace");
  assert.equal(await input.inputValue(), "");
  assert.deepEqual((await saved()).paper, header.paper);
  await page.focus("#ime");
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Control+Enter");
  const second = page.locator('#paper .sheet[data-page="1"][data-raster]');
  await second.waitFor();
  await second.dblclick({position:await point(.03)});
  const shared = second.locator('.page-band[aria-label="页眉"]:focus');
  assert.equal(await shared.inputValue(), "观察记录");
  await shared.fill("两页共用");
  await page.keyboard.press("Enter");
  await page.fill("#page", "1");
  await page.press("#page", "Enter");
  await sheet.dblclick({position:await point(.03)});
  assert.equal(await input.inputValue(), "两页共用");
  await page.keyboard.press("Escape");
  await page.click("#mode");
  for (const y of [.03, .97]) {
    await sheet.dblclick({position:await point(y)});
    assert.equal(await input.count(), 0);
  }
  console.log("Word page margins verified inline editing, selection, history, clearing and read-only mode");
}

export async function wordInsert(page, url) {
  const { tab, act, saved } = await manuscript(page, url);
  await act("行距");
  assert.equal((await saved()).paragraphs[0].spacing[5], 1.5);
  await tab("插入");
  for (const label of ["制表符","软回车","特殊符号"]) await act(label);
  assert.equal((await saved()).text, "\t\u2028§");
  await act("组件");
  assert.equal((await saved()).objects.length, 1);
  const equation = "sqrt(x^2+1)/2";
  await act("公式", equation);
  await act("编辑公式");
  await page.locator("#prompt[open]").waitFor();
  assert.equal(await page.inputValue("#payload"), equation);
  await page.fill("#payload", "x^3");
  await page.click("#prompt button[value=ok]");
  const objects = (await saved()).objects;
  assert.equal(objects.length, 2);
  assert(JSON.stringify(objects).includes("x^3"));
  const generation = await page.getAttribute("#paper", "data-generation");
  const chooser = page.waitForEvent("filechooser");
  await act("图片");
  await (await chooser).setFiles({ name:"插图.png", mimeType:"image/png",
    buffer:await readFile(new URL("../../../packaging/icon.png", import.meta.url)) });
  await page.waitForFunction(prev => document.querySelector("#paper").dataset.generation !== prev, generation);
  assert.equal((await saved()).floats.length, 1);
  await act("裁剪图片", "10, 20, 15.5, 0");
  const cropped = (await saved()).floats[0];
  assert.deepEqual(cropped.slice(-4), [10000,20000,15500,0]);
  await act("重置裁剪");
  assert((await saved()).floats[0].length < cropped.length);
  await act("题注", "图一 · 新景");
  assert((await saved()).text.endsWith("\n图一 · 新景"));
  await act("题注", "图一 · 更新");
  assert((await saved()).text.endsWith("\n图一 · 更新"));
  await act("题注", "");
  assert(!(await saved()).text.includes("图一"));
  await act("移除图片");
  assert.equal((await saved()).floats.length, 0);
  await act("插入表格", "2 × 3");
  const rowText = doc => doc.text.split("\n").filter((_,i) => doc.paragraphs[i].style[3]);
  assert.deepEqual(rowText(await saved()), ["\t\t","\t\t"]);
  await act("上方插行");
  assert.deepEqual(rowText(await saved()), ["\t\t","\t\t","\t\t"]);
  await act("左侧插列");
  assert.deepEqual(rowText(await saved()), ["\t\t\t","\t\t\t","\t\t\t"]);
  await page.click("#panel-undo");
  await page.click("#panel-undo");
  assert.deepEqual(rowText(await saved()), ["\t\t","\t\t"]);
  await act("下方插行");
  await act("右侧插列");
  assert.deepEqual(rowText(await saved()), ["\t\t\t","\t\t\t","\t\t\t"]);
  await act("删除行");
  await act("删除列");
  assert.deepEqual(rowText(await saved()), ["\t\t","\t\t"]);
  await act("题注", "表一");
  assert((await saved()).text.includes("\n表一"));
  await page.click("#panel-undo");
  await act("删除表格");
  assert.equal(rowText(await saved()).length, 0);
  console.log("Word insert verified table structure, picture cropping, editing and removing captions");
}

export async function wordChanges(page, url) {
  const { tab, act, saved } = await manuscript(page, url);
  await page.focus("#ime");
  await page.keyboard.insertText("开篇");
  await page.selectOption("#样式", "标题 1");
  await page.focus("#ime");
  await page.keyboard.insertText("\n这里是正文。\n第二节");
  await page.selectOption("#样式", "标题 2");
  const original = await saved();
  assert.deepEqual(original.paragraphs.map(p => p.styleName), ["标题 1","正文","标题 2"]);
  await tab("修订");
  await act("修订");
  for (const [key, text] of [["Home","序"],["End","终"]]) {
    await page.focus("#ime");
    await page.keyboard.press("Control+" + key);
    await page.keyboard.insertText(text);
  }
  await act("修订");
  const changed = await saved();
  assert.equal(changed.changes.length, 2);
  assert.equal(changed.text, "序" + original.text + "终");
  for (const command of ["下一修订","上一修订"]) {
    const prior = await page.textContent("#toast");
    await act(command);
    await page.waitForFunction(last => document.querySelector("#toast").textContent !== last, prior);
    assert.match(await page.textContent("#toast"), /[12] \/ 2/);
  }
  for (const command of ["接受","拒绝","全部接受","全部拒绝"]) {
    await act(command);
    const result = await saved();
    assert.equal(result.changes?.length ?? 0, command.startsWith("全部") ? 0 : 1);
    if (command === "全部接受") assert.equal(result.text, changed.text);
    if (command === "全部拒绝") assert.equal(result.text, original.text);
    await page.click("#panel-undo");
    assert.equal((await saved()).changes.length, 2);
  }
  console.log("Word headings, tracked edits, review and undo verified in the saved document");
}
