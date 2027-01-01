import { workspaceAssistant } from "../app/web/tests/workspace-assistant.mjs";
import { fileAccess } from "../app/web/tests/file-access.mjs";
import { fileMenu } from "../app/web/tests/file-menu.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join, resolve, extname, sep } from "node:path";
import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import typing from "./typing.mjs";
import presentation from "../app/web/tests/presentation.mjs";
import providers from "../app/web/tests/providers.mjs";
import presence from "../app/web/tests/presence.mjs";
import assistant from "../app/web/tests/assistant.mjs";
import { checkCollaborationPanel } from "../app/web/tests/collaboration.mjs";
import printing from "../app/web/tests/print.mjs";
import { sheetRibbon } from "../app/web/tests/sheet-ribbon.mjs";
import { sheetAnalysis } from "../app/web/tests/sheet-analysis.mjs";
import { wordContext } from "../app/web/tests/word-context.mjs";
import { sheetContext } from "../app/web/tests/sheet-context.mjs";
import { slidesContext } from "../app/web/tests/slides-context.mjs";
import { wordScroll } from "../app/web/tests/word-scroll.mjs";
import { wordNavigation } from "../app/web/tests/word-navigation.mjs";
import { slidesRibbon, slideCompatibility } from "../app/web/tests/slides-ribbon.mjs";
import { wordRibbon, wordPageBands, wordInsert, wordChanges } from "../app/web/tests/word-ribbon.mjs";
import { wordProof } from "../app/web/tests/word-proof.mjs";
import { wordDrag } from "../app/web/tests/word-drag.mjs";
import sheetDrag from "../app/web/tests/sheet-drag.mjs";
import { slidesDrag } from "../app/web/tests/slides-drag.mjs";
import panelHistory from "../app/web/tests/panel-history.mjs";
import workspace from "../app/web/tests/workspace.mjs";
import { reactEditor } from "../app/web/tests/react.mjs";
import { canvasEditor } from "../app/web/tests/canvas.mjs";
import paging from "../app/web/tests/browser.mjs";

const root = resolve(process.env.OFFICE_WEB_ROOT || "build/web");
const types = { ".mjs":"text/javascript", ".wasm":"application/wasm", ".css":"text/css",
  ".svg":"image/svg+xml", ".html":"text/html", ".otf":"font/otf", ".ttf":"font/ttf", ".json":"application/json" };
const server = createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const file = resolve(root, "." + name);
    if (!file.startsWith(root + sep)) throw Error("outside site");
    const bytes = await readFile(file);
    res.writeHead(200, { "Content-Type":types[extname(file)] ?? "application/octet-stream" });
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
const work = await mkdtemp(join(tmpdir(),"scoop-browser-"));
const old = process.cwd();
let browser;
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  for (const name of ["mixed.wordlite","table.wordlite"]) {
    await writeFile(join(work,name),gunzipSync(await readFile("app/web/tests/fixtures/" + name + ".gz")));
  }
  process.chdir(work);
  browser = await chromium.launch({ channel:"chrome", ignoreDefaultArgs:["--hide-scrollbars"], timeout:0 });
  const home = "http://127.0.0.1:" + server.address().port + "/index.html";
  const entry = (await readFile(join(root, "index.html"), "utf8")).match(/src="([^"]+\/office\.mjs)"/)[1];
  const runtime = new URL("office-editor.mjs", new URL(entry, home)).href;
  const url = new URL("compat.html", runtime).href;
  async function checkPage(test) {
    const context = await browser.newContext({ viewport:{width:1366,height:900} });
    // A slow render or download is not a functional failure. Apply this to
    // every page, including popups, and surface actual browser errors.
    context.setDefaultTimeout(0);
    context.setDefaultNavigationTimeout(0);
    const failure = Promise.withResolvers();
    context.on("page", page => {
      page.on("crash", () => failure.reject(new Error("Editor page crashed")));
      page.on("pageerror", failure.reject);
    });
    context.on("response", response => {
      const path = new URL(response.url()).pathname;
      if (/\.(?:mjs|wasm|css|html)$/.test(path) && response.status() >= 400)
        failure.reject(new Error(`HTTP ${response.status()} loading ${path}`));
    });
    try {
      const page = await context.newPage();
      await Promise.race([test(page, url), failure.promise]);
    } finally {
      await context.close();
    }
  }
  await checkPage(page => canvasEditor(page, home, runtime));
  await checkPage(page => reactEditor(page, home, runtime));
  // Exercise the existing worker and DOM integrations at their compatibility entry.
  for (const test of [wordPageBands, wordRibbon, fileMenu, fileAccess, workspaceAssistant, wordInsert, wordChanges, slidesRibbon, slideCompatibility, wordNavigation, wordScroll, wordProof, sheetRibbon, sheetAnalysis, wordDrag, sheetDrag, slidesDrag, panelHistory, presentation, wordContext, sheetContext, slidesContext])
    await checkPage(test);
  await checkPage(async editing => {
    await checkCollaborationPanel(editing, url);
    await assistant(editing, url);
    await presence(editing, url);
    await providers(editing, root, new URL(url).pathname);
    await printing(editing, url);
  });
  await checkPage(async page => {
    await page.goto(url);
    await page.click("[data-filter=slide]");
    assert.equal(await page.locator("#sessions button:visible").count(), 1);
    await page.click("[data-new=sheet]");
    await page.waitForFunction(() => document.querySelector("#name").value === "未命名工作簿");
    await page.click("#go-home");
    await page.click("#help");
    await page.keyboard.press("Escape");
    assert(await page.isVisible("#home"));
    await page.goto(url + "?app=text");
    await typing(page);
    console.log(await workspace(page));
    console.table((await paging(page)).map(({file, reading, pages, first, seekMs, editMs}) =>
      ({file, reading, pages, first, seekMs, editMs})));
  });
} finally {
  process.chdir(old);
  await browser?.close();
  server.close();
  await rm(work, {recursive:true,force:true});
}
