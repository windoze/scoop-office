import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function slideLayouts(page,url) {
  await page.goto(url);
  await page.click("[data-new=slide]");
  const frame = page.locator(".sl-frame");
  const hints = frame.locator(".sl-hint");
  await hints.first().waitFor();
  assert.deepEqual(await hints.allTextContents(),["单击此处添加标题","单击此处添加副标题"]);
  assert.equal(await page.locator(".sl-mini .sl-hint").count(),0);
  const port = await page.evaluateHandle(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    return (await import(entry)).connectPresentation({actor:"observer",instance:"layouts"},{});
  });
  const deck = () => port.evaluate(p => p.snapshot().document);
  const last = async () => (await deck()).slides.at(-1);
  assert.equal((await deck()).slides.length,1);
  assert.equal((await last()).layout,"title");
  assert.deepEqual((await last()).shapes.map(s=>[s.placeholder,s.text]),[["ctrTitle",""],["subTitle",""]]);
  await page.keyboard.press("Control+m");
  assert.equal((await last()).layout,"obj");
  await page.click("#panel-undo");
  assert.equal((await deck()).slides.length,1);
  // The clickable empty header extends above the first line of actual text.
  await hints.first().click({position:{x:12,y:12}});
  const field = frame.locator(".sl-edit");
  assert.equal(await field.inputValue(),"");
  await field.fill("季度分享");
  await field.press("Escape");
  assert.equal((await last()).shapes[0].text,"季度分享");
  await page.click("#panel-undo");
  assert.equal(await hints.count(),2);
  await page.click("#panel-redo");
  await hints.first().press("Enter");
  assert.equal(await field.inputValue(),"");
  await field.press("Escape");
  await page.click(".sl-play");
  await page.locator(".sl-playing").waitFor();
  assert.equal(await hints.count(),0);
  await page.keyboard.press("Escape");
  await page.locator(".sl-playing").waitFor({state:"detached"});
  assert.equal(await hints.count(),1);
  await page.locator(".sl-stage").press("Control+m");
  assert.equal((await last()).layout,"obj");
  assert.deepEqual((await last()).shapes.map(s=>s.placeholder),["title","obj"]);
  const layouts = [
    ["标题幻灯片","title",2],["标题和内容","obj",2],["节标题","secHead",2],
    ["两栏内容","twoObj",3],["比较","twoTxTwoObj",5],["仅标题","titleOnly",1],
    ["空白","blank",0],["内容与标题","objTx",3],["图片与标题","picTx",3],
    ["标题和竖排文字","vertTx",2],["竖排标题与文本","vertTitleAndTx",2]
  ];
  const toggle = page.getByRole("button",{name:"选择新建幻灯片版式"});
  const menu = page.getByRole("menu",{name:"新建幻灯片版式"});
  await toggle.press("ArrowDown");
  assert.deepEqual(await menu.getByRole("menuitem").allTextContents(),layouts.map(([label])=>label));
  await page.keyboard.press("ArrowDown");
  assert.equal(await menu.locator(":focus").textContent(),"两栏内容");
  await page.keyboard.press("Escape");
  await menu.waitFor({state:"hidden"});
  assert.equal((await deck()).slides.length,2);
  for (const [label,kind,count] of layouts) {
    await toggle.click();
    const choice = menu.getByRole("menuitem",{name:label,exact:true});
    assert.equal(await choice.locator(".sl-layout-box").count(),count);
    await choice.click();
    const slide = await last();
    assert.equal(slide.layout,kind);
    assert.equal(slide.shapes.length,count);
    assert.equal(await hints.count(),count);
    assert(slide.shapes.every((s,i)=>s.text==="" && s.placeholderIndex===i));
    if (kind === "vertTx") assert.deepEqual(slide.shapes.map(s=>s.rotation),[0,90]);
    if (kind === "vertTitleAndTx") assert.deepEqual(slide.shapes.map(s=>s.rotation),[90,90]);
    if (kind !== "picTx") continue;
    const file = page.waitForEvent("filechooser");
    await frame.locator(".sl-picture-hint").click();
    await (await file).setFiles({name:"示意图.png",mimeType:"image/png",
      buffer:await readFile(new URL("../../../packaging/icon.png",import.meta.url))});
    await frame.locator(".sl-selected img").waitFor();
    assert.deepEqual((await last()).shapes.map(s=>s.kind),["text","text","picture"]);
    await page.click("#panel-undo");
    assert.equal(await frame.locator(".sl-picture-hint").count(),1);
    await page.click("#panel-redo");
    await frame.locator("img").waitFor();
  }
  const slides = (await deck()).slides;
  assert.equal(new Set(slides.map(s=>s.uid)).size,layouts.length+2);
  await page.locator(".sl-tabs").getByText("设计",{exact:true}).click();
  for (const [name] of layouts) assert.equal(await page.locator(".sl-options").getByText(name,{exact:true}).count(),1);
  await page.locator(".sl-options").getByText("标题幻灯片",{exact:true}).click();
  const cover = await last();
  assert.deepEqual(cover.shapes.map(s=>s.rotation),[0,0]);
  assert.deepEqual(cover.shapes.map(s=>s.size),slides[0].shapes.map(s=>s.size));
  assert(!JSON.stringify(await deck()).includes("单击此处添加"));
  await page.click("#mode");
  assert.equal(await hints.count(),0);
  await page.click("#mode");
  assert.equal(await hints.count(),2);
  await page.evaluate(() => { window.onbeforeunload = null; });
  console.log("Presentation cover, layout gallery, placeholders, picture replacement and playback passed");
}

export async function slidesRibbon(page, url) {
  await slideLayouts(page,url);
  await page.goto(url + "?app=slide");
  await page.locator(".sl-frame .sl-object").first().waitFor();
  const port = await page.evaluateHandle(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    return (await import(entry)).connectPresentation({actor:"observer",instance:"controls"}, {});
  });
  const doc = () => port.evaluate(p => p.snapshot().document);
  const first = async () => (await doc()).slides[0];
  const thumb = i => page.locator('[data-thumb="' + i + '"]').click();
  const command = async control => {
    assert.equal(await control.count(), 1, "Missing or ambiguous " + control);
    assert(await control.isEnabled(), "Unavailable " + control);
    await control.click();
  };
  const tab = label => command(page.locator(".sl-tabs").getByText(label, {exact:true}));
  const click = label => command(page.locator(".sl-options").getByText(label,{exact:true}));
  const top = name => command(page.locator("#panel-tools").getByRole("button",{name,exact:true}));
  const original = await doc();
  const n = original.slides.length;
  await top("新建幻灯片");
  assert.equal((await doc()).slides.length, n+1);
  assert.equal((await doc()).slides[1].layout,"obj");
  await top("复制当前幻灯片");
  let pages = (await doc()).slides;
  assert.equal(pages.length, n+2);
  assert.notEqual(pages[1].uid,pages[2].uid);
  assert.equal(pages[1].shapes.length, pages[2].shapes.length);
  await top("删除当前幻灯片");
  await thumb(1);
  await top("删除当前幻灯片");
  assert.deepEqual((await doc()).slides.map(p=>p.uid), original.slides.map(p=>p.uid));
  await thumb(0);
  await tab("幻灯片");
  await click("下移页");
  assert.equal((await doc()).slides[1].uid, original.slides[0].uid);
  await click("上移页");
  assert.equal((await first()).uid, original.slides[0].uid);
  await thumb(1);
  await click("新建节");
  const addedSection = (await doc()).slides[1].section;
  assert(addedSection);
  await click("上移节");
  assert.equal((await first()).section,addedSection);
  await click("下移节");
  assert.equal((await doc()).slides[1].uid, original.slides[1].uid);
  await click("移除节");
  assert(!(await doc()).slides.some(s=>s.section===addedSection));
  assert.equal((await doc()).slides[1].section,(await first()).section);
  await thumb(0);
  await tab("设计");
  for (const name of ["海岸","暖纸","Scoop"]) {
    await click(name);
    assert.equal((await doc()).theme.name, name);
  }
  for (const [name, layout] of [["标题和内容","obj"],["仅标题","titleOnly"],["标题幻灯片","title"],["空白","blank"]]) {
    await click(name);
    assert.equal((await first()).layout, layout);
  }
  await tab("对象");
  const shapes = async () => (await first()).shapes;
  const item = async () => (await shapes()).at(-1);
  for (const [name,kind] of [["插入矩形","rect"],["插入椭圆","ellipse"]]) {
    await top(name);
    assert.equal((await item()).kind,kind);
  }
  await click("直线");
  assert.equal((await item()).kind,"line");
  const penField = label => page.locator(".sl-options").getByLabel(label,{exact:true});
  await penField("线宽").fill("4");
  await penField("线宽").blur();
  await penField("线型").selectOption("lgDash");
  await penField("起点").selectOption("stealth");
  await penField("终点").selectOption("triangle");
  await penField("终点宽度").selectOption("lg");
  await penField("复合线").selectOption("dbl");
  const pen = (await item()).lineStyle;
  assert.equal(pen.width,4);
  assert.equal(pen.end.width,20);
  assert.equal(pen.start.kind,"stealth");
  assert.equal(pen.compound,"dbl");
  assert.deepEqual(pen.pattern,[8,3]);
  assert(await page.locator(".sl-frame svg marker").count() >= 2);
  assert(await page.locator('.sl-frame [stroke-dasharray="32 12"]').count() >= 2);
  await penField("线条填充").selectOption("linear");
  assert.equal((await item()).lineStyle.stops.length, 2);
  await click("添加光圈");
  assert.equal((await item()).lineStyle.stops.length, 3);
  await penField("线条填充").selectOption("radial");
  assert((await item()).lineStyle.radial);
  await penField("线条填充").selectOption("pattern");
  await penField("图案类型").selectOption("zigZag");
  const patterned = (await item()).lineStyle;
  assert.equal(patterned.hatch, "zigZag");
  assert(patterned.tile.length > 0);
  assert.equal(patterned.end.kind, "triangle");
  assert.deepEqual(patterned.pattern, [8,3]);
  await top("插入文本框");
  if (await page.locator(".sl-edit").isVisible()) await page.locator(".sl-edit").blur();
  assert.equal((await item()).kind,"text");
  for (const [name,key] of [["加粗","bold"],["斜体","italic"],["下划线","underline"],
    ["水平翻转","flipX"],["垂直翻转","flipY"],["项目符号","bullet"]]) {
    const before = !!(await item())[key];
    if (["bold","italic","underline"].includes(key)) await top(name);
    else await click(name);
    assert.notEqual(!!(await item())[key],before,name);
  }
  for (const [name,align] of [["居右","right"],["居中","center"],["居左","left"]]) {
    await top(name);
    assert.equal((await item()).align,align);
  }
  await page.fill(".sl-size","26");
  await page.press(".sl-size","Tab");
  assert.equal((await item()).size,26);
  for (const [name,key] of [["字色","color"],["填充","fill"],["背景","background"]]) {
    await page.getByLabel(name,{exact:true}).fill("#1d81a5");
    assert.equal((key === "background" ? await first() : await item())[key], "1D81A5");
  }
  await top("清除填充");
  assert.equal((await item()).fill,"");
  await click("无轮廓");
  assert.equal((await item()).stroke,"");
  const before = (await shapes()).length;
  await click("复制");
  await click("粘贴");
  assert.equal((await shapes()).length,before+1);
  await click("剪切");
  assert.equal((await shapes()).length,before);
  await click("粘贴");
  await click("复制对象");
  assert.equal((await shapes()).length,before+2);
  const id = (await item()).uid;
  await tab("排列");
  for (const [name,at] of [["下移一层",before],["上移一层",before+1],["置于底层",0],["置于顶层",before+1]]) {
    await click(name);
    assert.equal((await shapes())[at].uid,id,name);
  }
  for (const [name,key,side] of [["左对齐","x",0],["右对齐","x",1],["水平居中","x",.5],
    ["顶端对齐","y",0],["底端对齐","y",1],["垂直居中","y",.5]]) {
    await click(name);
    const size = key === "x" ? "width" : "height", current = await item();
    assert.equal(current[key],((await doc())[size]-current[size])*side,name);
  }
  const degrees = (await item()).rotation;
  await click("右转 90°");
  assert.equal((await item()).rotation, (degrees+90)%360);
  await click("左转 90°");
  assert.equal((await item()).rotation, degrees);
  await tab("动画");
  for (const [name, type] of [["出现","appear"],["飞入","fly"],["擦除","wipe"]]) {
    await click(name);
    assert.equal((await first()).animations.at(-1).effect,type);
  }
  await click("提前");
  assert.equal((await first()).animations.at(-2).effect,"wipe");
  await click("推后");
  assert.equal((await first()).animations.at(-1).effect,"wipe");
  const effects = (await first()).animations.length;
  await click("删除动画");
  assert.equal((await first()).animations.length,effects-1);
  await tab("切换");
  await click("擦除");
  assert.equal((await first()).transition.effect,"wipe");
  await click("无");
  assert.equal((await first()).transition.effect,"none");
  const beforeClick = (await first()).transition.click;
  await click("自动换页");
  assert((await first()).transition.advance >= 0);
  await click("单击换页");
  assert.notEqual((await first()).transition.click,beforeClick);
  await page.click("#panel-undo");
  await page.click("#panel-undo");
  await tab("表格");
  await click("插入表格");
  const grid = page.locator(".sl-frame .sl-selected table");
  const cells = await grid.locator("td").count();
  await click("添加行");
  await click("添加列");
  assert(await grid.locator("td").count() > cells);
  await click("删除末列");
  await click("删除末行");
  assert.equal(await grid.locator("td").count(),cells);
  await click("编辑内容");
  await page.locator(".sl-edit").fill("列一\t列二\n甲\t乙");
  await page.locator(".sl-edit").blur();
  assert.equal((await item()).text,"列一\t列二\n甲\t乙");
  const file = page.waitForEvent("filechooser");
  await top("插入图片");
  await (await file).setFiles({ name:"样本.png", mimeType:"image/png",
    buffer:await readFile(new URL("../../../packaging/icon.png", import.meta.url)) });
  await page.locator(".sl-frame .sl-selected img").waitFor();
  assert.equal((await item()).kind,"picture");
  await tab("对象");
  await click("全选对象");
  for (const op of ["等宽","等高","横向分布","纵向分布"]) {
    await click(op);
    const all = await shapes();
    if (op === "等宽" || op === "等高") {
      assert.equal(new Set(all.map(v=>v[op==="等宽"?"width":"height"])).size, 1);
    } else {
      const axis = op==="横向分布"?"x":"y";
      const points = all.map(v=>v[axis]).sort((a,b)=>a-b);
      const step = (points.at(-1) - points[0]) / (points.length - 1);
      assert(step > 0);
      points.forEach((v,i) => assert(Math.abs(v - (points[0]+step*i)) <= 1, op));
    }
  }
  await click("预览");
  await page.locator(".sl-playing").waitFor();
  await page.keyboard.press("Escape");
  await thumb(1);
  await tab("放映");
  await click("从当前页开始");
  assert.match(await page.locator(".sl-position").innerText(), /^2\s*\//);
  await page.keyboard.press("Escape");
  await page.locator(".sl-playing").waitFor({state:"detached"});
  console.log("Presentation ribbon verified pages, themes, shapes, text, arranging, animations, tables and playback");
}

export async function slideCompatibility(page, url) {
  await page.goto(url + "?app=slide");
  await page.locator(".sl-frame .sl-object").first().waitFor();
  const connect = () => page.evaluateHandle(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    return (await import(entry)).connectPresentation({actor:"observer",instance:"pptx"}, {});
  });
  let observer = await connect();
  const doc = () => observer.evaluate(p => p.snapshot().document);
  const first = async () => (await doc()).slides[0];
  const item = async () => (await first()).shapes.at(-1);
  const command = async (selector, label) => {
    const button = page.locator(selector).getByRole("button", {name:label, exact:true});
    assert.equal(await button.count(), 1, label);
    assert(await button.isEnabled(), label);
    await button.click();
  };
  const tab = name => command(".sl-tabs", name);
  const click = name => command(".sl-options", name);
  const control = label => page.locator(".sl-options").getByLabel(label, {exact:true});
  const edit = async (label, text) => {
    const field = control(label);
    assert.equal(await field.count(), 1, label);
    await field.fill(text);
    await field.blur();
  };

  await tab("母版");
  await click("新建母版");
  const background = page.locator("#panel-tools").getByLabel("背景", {exact:true});
  assert(await background.isDisabled());
  const beforeDrop = await first();
  await page.locator(".sl-template-preview").evaluate(board => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", "避免拖入被遮住的幻灯片");
    const box = board.getBoundingClientRect();
    for (const name of ["dragover", "drop"]) board.dispatchEvent(new DragEvent(name, {
      bubbles:true, cancelable:true, dataTransfer, clientX:box.left + box.width/2, clientY:box.top + box.height/2,
    }));
  });
  assert.deepEqual(await first(), beforeDrop);
  const master = (await doc()).templates.findLast(t => t.kind === "master");
  const layout = (await doc()).templates.find(t => t.parent === master.uid);
  const template = async uid => (await doc()).templates.find(t => t.uid === uid);
  const chooseTemplate = uid => control("母版和版式").selectOption(String(uid));
  await click("新增文本");
  await edit("对象文字", "");
  assert.equal((await template(master.uid)).shapes[0].text,"");
  await edit("对象文字", "月度报告");
  await edit("模板背景", "#e8ecfa");
  assert.equal((await template(master.uid)).background, "E8ECFA");
  await click("新增占位符");
  const slot = (await template(master.uid)).shapes.at(-1);
  assert(slot.placeholder);
  assert.equal(await control("模板对象").inputValue(), String(slot.uid));
  for (const [name,property] of [["水平翻转","flipX"],["垂直翻转","flipY"]]) {
    await click(name);
    assert((await template(master.uid)).shapes.at(-1)[property]);
  }
  for (const [label,field,n] of [["左","x",94],["上","y",57],["宽度","width",405],["高度","height",116],
    ["旋转角度","rotation",8],["文字大小","size",24]]) {
    await edit(label,String(n));
    assert.equal((await template(master.uid)).shapes.at(-1)[field], n);
  }
  await edit("文字颜色","#1122dd");
  await edit("对象填充","#ddffcc");
  assert.equal((await template(master.uid)).shapes.at(-1).color,"1122DD");
  assert.equal((await template(master.uid)).shapes.at(-1).fill,"DDFFCC");
  await click("删除模板对象");
  assert.equal((await template(master.uid)).shapes.length,1);
  await click("新建版式");
  const temporary = (await doc()).templates.at(-1);
  assert.equal(temporary.parent,master.uid);
  await click("复制");
  const duplicateLayout = (await doc()).templates.at(-1);
  assert.notEqual(duplicateLayout.uid,temporary.uid);
  await click("删除");
  assert.equal(await template(duplicateLayout.uid),undefined);
  await chooseTemplate(temporary.uid);
  await click("删除");
  assert.equal(await template(temporary.uid),undefined);
  await chooseTemplate(layout.uid);
  await edit("名称", "销售月报");
  await click("母版图形");
  assert.equal((await template(layout.uid)).showMaster,false);
  assert.doesNotMatch(await page.locator(".sl-template-preview").innerText(),/月度报告/);
  await click("母版图形");
  assert.match(await page.locator(".sl-template-preview").innerText(),/月度报告/);
  await click("应用版式");
  assert.equal((await first()).layoutId, layout.uid);
  await click("显示背景图形");
  assert.equal((await first()).showMaster,false);
  await click("显示背景图形");
  assert.equal((await first()).showMaster,true);
  await tab("表格");
  assert(await background.isEnabled());
  assert.match(await page.locator(".sl-frame .sl-backdrop").innerText(), /月度报告/);
  await click("插入表格");
  const flags = [["首行","firstRow"],["带状行","bandRow"],["首列","firstCol"],["带状列","bandCol"],
    ["末行","lastRow"],["末列","lastCol"]];
  for (const [label,key] of flags) {
    await click(label);
    assert.equal((await item()).table[key],true,label);
  }
  await edit("行号","2");
  await edit("列号","2");
  await edit("单元格文字","第二行第二列");
  assert.match((await item()).text,/第二行第二列/);
  await edit("单元格文字","");
  assert.equal((await item()).text.split("\n")[1].split("\t")[1],"");
  await edit("单元格文字","第二行第二列");
  await edit("行号","1");
  await edit("列号","1");
  await edit("行高","44");
  await edit("列宽","176");
  await edit("边框颜色","#b04041");
  await edit("边框宽度","2");
  await control("垂直对齐").selectOption("ctr");
  await control("文字对齐").selectOption("right");
  await edit("单元格填充", "#dee1ff");
  await edit("单元格字体", "Georgia");
  await edit("单元格字色", "#30418c");
  await edit("单元格字号", "21");
  const style = async () => (await item()).table.cells[0].paragraphs[0].runs[0].style;
  for (const [label,key] of [["单元格加粗","bold"],["单元格斜体","italic"],["单元格下划线","underline"]]) {
    const active = (await style())[key];
    await click(label);
    assert.equal((await style())[key],!active,label);
    if (active) await click(label);
  }
  const table = page.locator(".sl-frame .sl-selected table");
  const cells = await table.locator("td").count();
  await click("合并单元格");
  assert.equal(await table.locator("td").count(), cells - 1);
  assert.equal(await table.locator("td").first().getAttribute("colspan"), "2");
  await page.click("#panel-undo");
  assert.equal(await table.locator("td").count(), cells);
  await page.click("#panel-redo");
  await click("拆分单元格");
  assert.equal(await table.locator("td").count(), cells);
  await click("合并单元格");
  const grid = (await item()).table;
  assert.equal(grid.cells[0].fill, "DEE1FF");
  await tab("图表");
  await click("插入 SmartArt");
  assert.equal((await item()).kind, "smartArt");
  assert.ok(await control("SmartArt 布局").locator("option").count() >= 168);
  await control("SmartArt 布局").selectOption("BulletTimeline");
  await page.waitForFunction(()=>document.querySelector('[aria-label="SmartArt 布局"]')?.value==="BulletTimeline");
  await control("SmartArt 布局").selectOption("hierarchy");
  const outline = "部门\n\t研发\n\t测试\n\t\t平台";
  await control("SmartArt 大纲").fill(outline);
  await control("SmartArt 大纲").blur();
  await click("反向排列");
  assert.equal((await item()).diagramReverse, true);
  assert.equal((await item()).diagramLayout, "hierarchy");
  assert.equal((await item()).text, outline);
  assert((await item()).visuals.some(s => s.text === "平台"));
  await click("插入图表");
  await control("图表类型").selectOption("line");
  assert.equal((await item()).chart.kind,"line");
  await edit("图表标题","");
  assert.equal((await item()).chart.title,"");
  await edit("图表标题", "客流量");
  await control("图表数据").fill("月份\t人数\n三月\t312\n四月\t410");
  await click("更新数据");
  assert.deepEqual((await item()).chart.series[0].values, ["312","410"]);
  assert.equal(await page.locator(".sl-frame .sl-selected svg").count(), 1);
  await tab("备注页");
  const number = t => t.shapes.find(s => s.placeholder === "sldNum");
  const notesMaster = async () => (await doc()).templates.find(t => t.kind === "notesMaster");
  await click("备注母版页码");
  assert.equal((await notesMaster()).showNumber,false);
  assert(number(await notesMaster()).hidden);
  await click("备注母版页码");
  assert.equal((await notesMaster()).showNumber,true);
  await edit("备注母版页码左", "135");
  await edit("备注母版页码上", "632");
  await edit("备注母版页码宽度", "150");
  await edit("备注母版页码高度", "36");
  await edit("备注母版页码字体", "Georgia");
  await edit("备注母版页码字号", "15");
  await edit("备注母版页码颜色", "#337788");
  await click("备注母版页码加粗");
  assert(number(await notesMaster()).bold);
  await edit("本页备注页码左", "127");
  await edit("本页备注页码上", "630");
  await edit("本页备注页码宽度", "155");
  await edit("本页备注页码高度", "33");
  await edit("本页备注页码字体", "Arial");
  await edit("本页备注页码字号", "16");
  await edit("本页备注页码颜色", "#773388");
  const wasBold = number((await first()).notesPage).bold;
  await click("本页备注页码加粗");
  assert.equal(number((await first()).notesPage).bold,!wasBold);
  await click("本页备注页码");
  assert(number((await first()).notesPage).hidden);
  await click("本页备注页码");
  assert(!number((await first()).notesPage).hidden);

  async function roundTrip(name) {
    await page.locator("#formats").selectOption("pptx");
    const downloaded = page.waitForEvent("download");
    await page.click("#download");
    await (await downloaded).saveAs(name + ".pptx");
    await page.waitForFunction(() => !document.querySelector("#download").disabled);
    await page.locator("#source").setInputFiles(name + ".pptx");
    await page.waitForFunction(n => document.querySelector("#name").value === n, name);
    observer = await connect();
  }
  await roundTrip("advanced");
  const deck = await doc();
  const slide = deck.slides[0];
  assert.equal(slide.layoutName, "销售月报");
  assert(deck.templates.some(t => t.kind === "master" && t.shapes.some(s => s.text === "月度报告")));
  const saved = slide.shapes.findLast(s => s.kind === "table").table;
  assert.equal(saved.cells[0].columns, 2);
  for (const [,key] of flags) assert.equal(saved[key],grid[key]);
  assert.equal(saved.heights[0],44);
  assert.equal(saved.widths[0],176);
  assert.equal(saved.cells[0].anchor,"ctr");
  assert.equal(saved.cells[0].align,"right");
  assert.deepEqual(saved.cells[0].weights,[2,2,2,2]);
  assert.deepEqual(saved.cells[0].borders,Array(4).fill("B04041"));
  assert.equal(saved.cells[0].fill, grid.cells[0].fill);
  assert.equal(saved.cells[0].paragraphs[0].runs[0].style.color, "30418C");
  assert.equal(saved.cells[0].paragraphs[0].runs[0].style.size, 21);
  assert.equal(saved.cells[0].paragraphs[0].runs[0].style.font,"Georgia");
  for (const key of ["bold","italic","underline"]) assert(saved.cells[0].paragraphs[0].runs[0].style[key]);
  assert.equal((await item()).chart.kind,"line");
  assert.equal((await item()).chart.title, "客流量");
  assert.deepEqual((await item()).chart.series[0].values, ["312","410"]);
  const defaults = number(deck.templates.find(t => t.kind === "notesMaster"));
  assert.deepEqual([defaults.x,defaults.y,defaults.width,defaults.height,defaults.size,defaults.bold,defaults.font,defaults.color],
    [135,632,150,36,15,true,"Georgia","337788"]);
  const field = number(slide.notesPage);
  assert.deepEqual([field.x,field.y,field.width,field.height,field.size,field.bold,field.font,field.color],
    [127,630,155,33,16,!wasBold,"Arial","773388"]);
  assert.equal(field.paragraphs[0].runs[0].field, "slidenum");
  console.log("PowerPoint masters, table spans, embedded chart and notes fields survived re-opening");

  // Insert a nested group through a second editor, then use the real ribbon to
  // edit its inner chart. Both copies must own independent chart packages.
  const result = await page.evaluate(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    const port = (await import(entry)).connectPresentation({actor:"agent",instance:"group"}, {write:true});
    const {document:deck, revision} = port.snapshot();
    const slide = deck.slides[0];
    const {chart, chartText} = slide.shapes.at(-1);
    const group = {uid:4501,kind:"group",text:"",x:64,y:62,width:430,height:268,rotation:22,flipY:true,
      viewport:{x:8,y:12,width:360,height:195}};
    const inner = {...group,uid:4502,x:12,y:16,width:334,height:175,rotation:10,flipY:false,flipX:true};
    inner.children = [{uid:4503,kind:"chart",text:"图表",chart,chartText,x:10,y:13,width:330,height:160}];
    group.children = [inner];
    const reply = port.submit(1, revision, [{slide:slide.uid, shape:group.uid, field:"shape", value:group}]);
    port.close();
    return reply.code;
  });
  assert.equal(result, "Applied");
  await roundTrip("group");
  const outer = page.locator(".sl-frame .sl-object[data-shape]").last();
  assert.equal(await outer.locator(".sl-group .sl-group svg").count(), 1);
  assert.equal(await outer.evaluate(n => n.style.transform), "rotate(22deg)");
  assert.equal(await outer.locator(".sl-group > .sl-object").first().evaluate(n => n.style.transform), "rotate(-10deg)");
  await outer.click();
  await tab("图表");
  await edit("旋转角度", "35");
  await control("组内对象").selectOption("4503");
  await edit("图表标题", "组合内的客流量");
  await control("图表数据").fill("月份\t人数\n五月\t518\n六月\t610");
  await click("更新数据");
  await tab("对象");
  await click("复制对象");
  await tab("图表");
  const duplicate = await item();
  const member = duplicate.children[0].children[0].uid;
  assert.notEqual(member, 4503);
  await control("组内对象").selectOption(String(member));
  await control("图表数据").fill("月份\t人数\n七月\t720\n八月\t820");
  await click("更新数据");
  await roundTrip("nested");
  const groups = (await first()).shapes.filter(s => s.kind === "group");
  assert.equal(groups.length, 2);
  for (const [index,g] of groups.entries()) {
    assert(g.flipY);
    assert.equal(g.rotation, 22);
    assert.deepEqual(g.viewport, {x:8,y:12,width:360,height:195});
    assert(g.children[0].flipX);
    assert.equal(g.children[0].rotation, 35);
    const chart = g.children[0].children[0].chart;
    assert.equal(chart.title, "组合内的客流量");
    assert.deepEqual(chart.series[0].values, index === 0 ? ["518","610"] : ["720","820"]);
  }
  console.log("Nested transforms and independently editable group charts survived re-opening");

  const added = await page.evaluate(async () => {
    const entry = document.querySelector('script[src$="/editor.mjs"]').src;
    const author = (await import(entry)).connectPresentation({actor:"author",instance:"runs"}, {write:true});
    const {document:deck, revision} = author.snapshot();
    const runs = [
      {text:"海岸观察 ",style:{font:"Georgia",size:26.5,bold:true,color:"703030"}},
      {text:"· 2026",style:{font:"Arial",size:18.8,italic:true,color:"006699"}},
    ];
    const layout = {left:24,indent:-18,line:{value:38},before:{value:6}};
    const shape = {uid:6201,kind:"text",text:runs.map(r=>r.text).join(""),
      x:60,y:60,width:450,height:96,paragraphs:[{runs,layout}]};
    const reply = author.submit(1, revision, [{slide:deck.slides[0].uid,shape:shape.uid,field:"shape",value:shape}]);
    author.close();
    return reply.code;
  });
  assert.equal(added,"Applied");
  await roundTrip("styled");
  const textBox = page.locator(".sl-frame .sl-canvas:not(.sl-template-preview) > .sl-object").last();
  assert.deepEqual(await textBox.locator(".sl-run-line").evaluate(line => {
    const css = getComputedStyle(line);
    return [css.paddingLeft,css.textIndent,css.paddingTop,getComputedStyle(line.firstElementChild).lineHeight];
  }),["24px","-18px","6px","38px"]);
  const runStyle = async () => (await item()).paragraphs[0].runs.map(({text,style})=>
    [text,style.font,style.size,style.bold,style.italic,style.color]);
  const expected = [
    ["海岸观察 ","Georgia",26.5,true,false,"703030"],
    ["· 2026","Arial",18.8,false,true,"006699"],
  ];
  assert.deepEqual(await runStyle(),expected);
  await textBox.dblclick();
  const fieldEditor = page.locator(".sl-frame .sl-edit");
  await fieldEditor.fill("新海岸观察 · 2026。");
  await fieldEditor.blur();
  await page.click("#panel-undo");
  assert.deepEqual(await runStyle(),expected);
  await page.click("#panel-redo");
  expected[0][0] = "新海岸观察 ";
  expected[1][0] = "· 2026。";
  assert.deepEqual(await runStyle(),expected);
  await roundTrip("restyled");
  assert.deepEqual(await runStyle(),expected);
  assert.deepEqual((await item()).paragraphs[0].layout,{left:24,indent:-18,line:{value:38},before:{value:6}});
  console.log("Rich text styles survived canvas editing, undo, redo and re-opening");
}
