// Run the installed Electron executable with its bundled UI, or an unpacked dev checkout.
import { _electron as electron } from "playwright-core";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "scoop-office-smoke-"));
const filename = join(dir, "本地编辑.docx");
const pkg = process.argv[2];
const executablePath = pkg ? resolve(pkg) : createRequire(import.meta.url)("electron");
const errors = [];
let app;
try {
  for (const second of [false, true]) {
    app = await electron.launch({ executablePath, args: [
      "--user-data-dir=" + dir, ...(pkg ? [] : ["."]), ...(second ? [filename] : [])
    ], timeout: 45000 });
    app.on("console", msg => { if (msg.type() === "error") console.log(msg.text()); });
    const page = await app.firstWindow();
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", msg => { if (msg.type() === "error") console.log(msg.text()); });
    page.setDefaultTimeout(22000);
    await page.waitForFunction(() => document.querySelector("#paper [data-raster] img")?.naturalWidth);
    assert.equal(await page.evaluate(() => typeof window.require), "undefined");
    const count = async () => +(await page.locator("#chars").innerText()).replace(/[^0-9]/g,"");
    if (!second) {
      await page.click('[data-new="text"]');
      await page.waitForFunction(() => document.getElementById("name").value === "未命名文档");
      await page.locator("#ime").focus();
      await page.keyboard.insertText("本机测试");
      await page.waitForFunction(() => document.querySelector("#status").textContent.includes("未保存"));
      assert.equal(await count(), 4);
      // Keep the OS picker out of CI. Exercise the real preload, IPC and file writes.
      await app.evaluate(({dialog}) => { dialog.showSaveDialog = async () => ({ canceled:true }); });
      await page.click("#download");
      await page.waitForFunction(() => !document.querySelector("#download").disabled);
      assert.match(await page.locator("#status").textContent(), /未保存/);
      await writeFile(filename, "previous");
      await app.evaluate(({dialog}, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled:false, filePath });
      }, filename);
      await page.click("#download");
      await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("已保存"));
      assert.equal((await readFile(filename)).subarray(0,2).toString(),"PK");
      for (const key of ["sheet","slide"]) {
        await page.click("#go-home");
        await page.click('[data-new="' + key + '"]');
        await page.waitForFunction(k => document.body.dataset.family === k, key);
      }
      await page.click('[data-app="text"]');
      assert.equal(await count(),4);
    } else {
      await page.waitForFunction(() => document.querySelector("#name").value === "本地编辑");
      assert.equal(await count(), 4);
      assert.equal(await page.locator("#home").isVisible(), false);
    }
    assert.deepEqual(errors, []);
    await app.close();
    app = undefined;
  }
  console.log("Verified desktop startup, sandbox, three sessions, cancel, save, relaunch and DOCX open");
} catch (error) {
  const page = app?.windows()[0];
  if (page) console.log(await page.evaluate(() => [location.href, document.querySelector("#toast")?.textContent,
    document.querySelector("#status")?.textContent, document.querySelector("#chars")?.textContent]), errors);
  throw error;
} finally {
  if (app) {
    for (const page of app.windows()) await page.evaluate(() => { window.onbeforeunload = null; }).catch(() => {});
    await app.close();
  }
  await rm(dir, { recursive:true, force:true });
}
