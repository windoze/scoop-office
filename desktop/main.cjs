const { app, BrowserWindow, dialog, Menu, ipcMain, protocol, net, session } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs/promises");
const { asset, exportName, readDocument, supported } = require("./files.cjs");

const base = "scoop-office://app/index.html";
const root = app.isPackaged ? path.join(process.resourcesPath, "web") : path.resolve(__dirname, "../build/web");
const args = process.argv.slice(app.isPackaged ? 1 : 2);
const options = new URLSearchParams();
if (args.includes("--read-only")) options.set("readonly", "1");
const family = args.find(x => /^--app=(text|sheet|slide)$/.test(x));
if (family) options.set("app", family.slice(6));
const entryURL = base + (options.size ? "?" + options : "");
const mac = process.platform === "darwin";
const windows = new Map();
const pending = [];
app.setName("Scoop Office");
app.setAppUserModelId("org.scooplang.office");
protocol.registerSchemesAsPrivileged([{ scheme: "scoop-office",
  privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);

const policies = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "img-src 'self' data: blob:",
  "connect-src 'self' blob:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
];

async function serve(request) {
  try {
    const file = asset(root, request.url);
    if (!file || request.method !== "GET") return new Response(null, { status: 403 });
    const response = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(response.headers);
    headers.set("Content-Security-Policy", policies.join("; "));
    const mime = { ".wasm":"application/wasm", ".mjs":"text/javascript", ".html":"text/html; charset=utf-8" };
    if (mime[path.extname(file)]) headers.set("Content-Type", mime[path.extname(file)]);
    return new Response(response.body, { status: response.status, headers });
  } catch { return new Response(null, { status: 404 }); }
}

function lockNavigation(win) {
  win.webContents.on("will-navigate", event => event.preventDefault());
  win.webContents.setWindowOpenHandler(({url}) => {
    if (/^scoop-office:\/\/app\/releases\/[0-9a-f]{24}\/licenses\/index\.html$/.test(url)) {
      const about = new BrowserWindow({ parent: win, width: 700, height: 540, autoHideMenuBar: true });
      lockNavigation(about);
      about.loadURL(url);
    }
    return { action: "deny" };
  });
}

function create(file) {
  const win = new BrowserWindow({
    title: "Scoop Office", width: 1360, height: 920, minWidth: 780, minHeight: 520,
    backgroundColor: "#f7f8fc", show: false, autoHideMenuBar: !mac,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false }
  });
  const contents = win.webContents;
  windows.set(contents, { win, file });
  win.on("closed", () => windows.delete(contents));
  lockNavigation(win);
  contents.on("will-prevent-unload", event => {
    const answer = dialog.showMessageBoxSync(win, { type: "warning",
      message: "有尚未保存的更改", detail: "关闭窗口会丢弃这个窗口中所有未保存的更改。",
      buttons: ["返回编辑", "丢弃并关闭"], defaultId: 0, cancelId: 0 });
    if (answer === 1) event.preventDefault();
  });
  win.once("ready-to-show", () => win.show());
  win.loadURL(entryURL);
}

function sender(event) {
  if (!windows.has(event.sender) || event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== entryURL) throw new Error("无效的窗口");
  return windows.get(event.sender);
}
ipcMain.on("office:ready", async event => {
  const entry = sender(event);
  const file = entry.file;
  entry.file = null;
  if (!file) return;
  try {
    const payload = await readDocument(file);
    if (!entry.win.isDestroyed()) entry.win.webContents.send("office:action", "file", payload);
  } catch (error) { dialog.showErrorBox("无法打开文件", error.message); }
});

ipcMain.handle("office:save", async (event, name, bytes) => {
  const { win } = sender(event);
  if (!(bytes instanceof Uint8Array)) throw new Error("无效的文件内容");
  const filename = exportName(name);
  const extension = path.extname(filename).slice(1);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: "另存为", defaultPath: filename,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }]
  });
  if (canceled || !filePath) return false;
  if (path.extname(filePath).toLowerCase() !== "." + extension) throw new Error("请保留原扩展名");
  // Never truncate an existing document on a failed write.
  const temp = await fs.mkdtemp(path.join(path.dirname(filePath), ".scoop-office-"));
  const staging = path.join(temp, "document");
  try {
    await fs.writeFile(staging, bytes, { flag: "wx", mode: 0o600 });
    await fs.rename(staging, filePath);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
  app.addRecentDocument(filePath);
  return path.basename(filePath);
});

function installMenu() {
  const action = cmd => (_, win) => {
    if (win && windows.has(win.webContents)) win.webContents.send("office:action", cmd);
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: "appMenu" }] : []),
    { label: "文件", submenu: [
      { label: "新建窗口", accelerator: "CommandOrControl+N", click: () => create() },
      { label: "打开…", accelerator: "CommandOrControl+O", click: action("open") },
      { label: "另存为…", accelerator: "CommandOrControl+S", click: action("save") },
      { type: "separator" }, { role: "close", label: "关闭窗口" }
    ] },
    { label: "编辑", submenu: [
      // The document history belongs to the active editor, not Chromium's
      // hidden textarea. Route clicks through the same actions as the ribbon.
      { label: "撤销", accelerator: "CommandOrControl+Z", click: action("undo") },
      { label: "重做", accelerator: mac ? "Command+Shift+Z" : "Control+Y", click: action("redo") },
      { type: "separator" },
      { role: "cut", label: "剪切" }, { role: "copy", label: "复制" },
      { role: "paste", label: "粘贴" }, { role: "selectAll", label: "全选", registerAccelerator: false }
    ] },
    { label: "视图", submenu: [
      { label: "起始页", accelerator: "CommandOrControl+Shift+H", click: action("home") },
      { role: "resetZoom", label: "实际大小" }, { role: "zoomIn", label: "放大界面" },
      { role: "zoomOut", label: "缩小界面" }, { role: "togglefullscreen", label: "全屏" }
    ] }, { role: "windowMenu", label: "窗口" }
  ]));
}

app.on("open-file", (event, file) => {
  event.preventDefault();
  if (app.isReady()) create(file);
  else pending.push(file);
});
app.whenReady().then(() => {
  protocol.handle("scoop-office", serve);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  installMenu();
  const mode = args.indexOf("--convert");
  if (mode !== -1) {
    require("./convert.cjs").convert(root, args[mode + 1], args[mode + 2])
      .then(() => app.exit(0), error => { console.error(error.message); app.exit(1); });
    return;
  }
  for (const file of args) if (!file.startsWith("-") && supported(file)) pending.push(path.resolve(file));
  if (!pending.length) create();
  else for (const file of new Set(pending)) create(file);
  app.on("activate", () => { if (!windows.size) create(); });
});
app.on("window-all-closed", () => { if (!mac) app.quit(); });
