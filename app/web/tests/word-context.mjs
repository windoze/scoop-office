import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function wordContext(page, url) {
  await page.goto(url);
  await page.click('[data-new="text"]');
  // The example behind the start screen may finish rendering before "new".
  await page.locator("#home").waitFor({state:"hidden"});
  assert.equal(await page.inputValue("#name"), "未命名文档");
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  const root = page.locator("#paper"), sheet = root.locator(".sheet").first();
  const menu = page.locator('.office-context-menu[role="menu"]');
  const item = label => menu.getByRole("menuitem", { name:label, exact:true });
  const generation = () => root.getAttribute("data-generation");
  const ready = before => page.waitForFunction(last => {
    const paper = document.getElementById("paper"), g = paper.dataset.generation;
    return g !== last && paper.firstElementChild?.dataset.raster === g + "-final";
  }, before);
  const edit = async action => {
    const before = await generation();
    await action();
    await ready(before);
  };
  const center = node => node.first().evaluate(element => {
    const b = element.getBoundingClientRect();
    return [b.x + b.width * .33, b.y + b.height / 2];
  });
  const inside = () => center(root.locator(".selection"));
  const switchMode = async reading => {
    await page.click("#mode");
    assert.equal(await page.getAttribute("#mode","aria-pressed"), String(reading));
    // Resizing the viewport can replace the selection overlay and send
    // a scroll event that dismisses a pending menu. Recheck after layout.
    await page.waitForFunction(async () => {
      const selection = document.querySelector("#paper .selection");
      const rect = selection?.getBoundingClientRect();
      if (!rect?.width || !rect.height) return false;
      await new Promise(requestAnimationFrame);
      const next = selection.getBoundingClientRect();
      return selection.isConnected && rect.x === next.x && rect.y === next.y &&
        rect.width === next.width && rect.height === next.height;
    }, null, {timeout:30000});
  };
  const openAt = async ([x,y]) => {
    await page.mouse.click(x,y,{button:"right"});
    await menu.waitFor({timeout:30000});
  };
  const prompt = async text => {
    await page.fill("#payload", text);
    await page.click('#prompt button[value="ok"]');
  };
  const invoke = async (label, text) => {
    assert.equal(await item(label).count(), 1, "Missing context item " + label);
    assert(await item(label).isEnabled(), "Disabled context item " + label);
    await item(label).click();
    if (text !== undefined) await prompt(text);
    await menu.waitFor({state:"hidden"});
  };
  const select = async () => {
    await page.locator("#ime").press("Control+a");
    await root.locator(".selection").first().waitFor();
  };
  const tab = name => page.locator("#tabs").getByText(name, {exact:true}).click();
  const tool = name => page.locator('#ribbon [data-command="' + name + '"]').click();
  const save = async () => {
    const downloaded = page.waitForEvent("download");
    await page.click("#files");
    await page.click('[data-file="save"]');
    const file = await downloaded;
    const doc = JSON.parse(await readFile(await file.path(), "utf8"));
    await file.delete();
    return doc;
  };
  const blank = async () => {
    await page.click("#files");
    await edit(() => page.click('[data-file="new"]'));
    await root.locator(".caret").waitFor();
  };

  await ready();
  const text = "甲乙丙丁";
  await page.focus("#ime");
  await edit(() => page.keyboard.insertText(text));
  await select();
  await openAt(await inside());
  await page.locator("#ime").dispatchEvent("scroll");
  assert(await menu.isVisible(), "Input scrolling should leave the document menu open");
  await page.locator("#viewport").dispatchEvent("scroll");
  assert.equal(await menu.count(), 0, "Scrolling the document should close its menu");
  await openAt(await inside());
  assert.match(await item("复制").locator("kbd").innerText(), /^(⌘|Ctrl\+)C$/);
  assert(await item("复制").isEnabled());
  assert(await item("剪切").isEnabled());
  assert(await item("重做").isDisabled());
  await invoke("复制");
  await page.waitForFunction(async value => await navigator.clipboard.readText() === value, text);
  await openAt(await inside());
  await edit(() => invoke("加粗"));
  const bold = (await save()).runs[0][2][1];
  await openAt(await inside());
  await edit(() => invoke("撤销"));
  assert((await save()).runs[0][2][1] < bold);
  await openAt(await inside());
  await edit(() => invoke("新建批注", "请核实"));
  await openAt(await inside());
  await edit(() => invoke("回复批注", "已核实"));
  assert(JSON.stringify((await save()).notes).includes("已核实"));
  await openAt(await inside());
  await edit(() => invoke("解决批注"));
  await openAt(await inside());
  assert(await item("重新打开批注").isEnabled());
  const address = "https://example.org/notes";
  await edit(() => invoke("添加链接", address));
  await openAt(await inside());
  await invoke("复制链接地址");
  await page.waitForFunction(async value => await navigator.clipboard.readText() === value, address);
  await switchMode(true);
  const original = await generation();
  await openAt(await inside());
  for (const label of ["剪切","粘贴","撤销","回复批注","移除链接"])
    assert.equal(await item(label).count(), 0, label);
  assert(await item("查看批注").isEnabled());
  await invoke("复制");
  await page.waitForFunction(async value => await navigator.clipboard.readText() === value, text);
  assert.equal(await generation(), original);
  await switchMode(false);
  await openAt(await inside());
  await edit(() => invoke("移除链接"));
  assert(!(await save()).notes.some(n => n[3] === address));
  const [x,y] = await inside();
  await openAt([x + 200, y]);
  assert(await item("剪切").isDisabled());
  assert(await item("复制").isDisabled());
  await edit(() => invoke("粘贴"));
  assert.equal((await save()).text, text + text);
  console.log("Word context verified selection, formatting, undo, clipboard, comments, links and read-only mode");

  await blank();
  await tab("插入");
  await edit(async () => {
    await tool("插入表格");
    await prompt("2 × 3");
  });
  await openAt(await center(root.locator(".caret")));
  await edit(() => invoke("右侧插列"));
  assert.equal((await save()).text.split("\n")[0], "\t\t\t");
  await openAt(await center(root.locator(".caret")));
  await edit(() => invoke("下方插行"));
  assert.equal((await save()).paragraphs.filter(p => p.style[3]).length, 3);
  await openAt(await center(root.locator(".caret")));
  await edit(() => invoke("删除表格"));
  assert.equal((await save()).paragraphs.filter(p => p.style[3]).length, 0);

  await blank();
  await tab("插入");
  await edit(async () => {
    const picker = page.waitForEvent("filechooser");
    await tool("图片");
    await (await picker).setFiles({ name:"图.png", mimeType:"image/png",
      buffer:await readFile(new URL("../../../packaging/icon.png", import.meta.url)) });
  });
  const picture = async () => {
    const b = await sheet.boundingBox();
    const ratio = b.width / Number(await root.getAttribute("data-width"));
    await openAt([b.x + b.width - 110 * ratio, b.y + 110 * ratio]);
  };
  await picture();
  await edit(() => invoke("裁剪图片","5, 10, 0, 0"));
  assert.deepEqual((await save()).floats[0].slice(-4), [5000,10000,0,0]);
  await picture();
  await edit(() => invoke("题注","图一"));
  assert((await save()).text.includes("图一"));
  await picture();
  await edit(() => invoke("移除图片"));
  assert.equal((await save()).floats.length, 0);
  console.log("Word context verified table row and column operations, crop, caption and picture removal");

  await blank();
  await tab("公式");
  await edit(async () => {
    await tool("公式");
    await prompt("sqrt(x^2+1)/2");
  });
  const [end, middle] = await center(root.locator(".caret"));
  await openAt([end - 10, middle]);
  await edit(() => invoke("编辑公式", "x^3"));
  assert(JSON.stringify((await save()).objects).includes("x^3"));

  await blank();
  await tab("修订");
  await tool("修订");
  await page.focus("#ime");
  await edit(() => page.keyboard.insertText("新文字"));
  await select();
  await openAt(await inside());
  assert(await item("接受修订").isEnabled());
  await edit(() => invoke("拒绝修订"));
  assert.equal((await save()).text, "");
  await openAt(await center(root.locator(".caret")));
  await edit(() => invoke("撤销"));
  assert.equal((await save()).text, "新文字");
  await root.locator(".selection").first().waitFor();
  await openAt(await inside());
  await edit(() => invoke("接受修订"));
  const accepted = await save();
  assert.equal(accepted.text, "新文字");
  assert.equal(accepted.changes?.length ?? 0, 0);
  console.log("Word context verified formula editing, rejecting a revision, undo and accepting it");
}
