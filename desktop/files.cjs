const path = require("node:path");
const { open } = require("node:fs/promises");

const extensions = ["docx","doc","odt","wps","xlsx","xls","ods","et","pptx","ppt","odp","dps","wordlite","json"];
const supported = file => extensions.includes(path.extname(file).slice(1).toLowerCase());
const limit = 64 * 1024 * 1024;

function asset(root, input) {
  const url = new URL(input);
  if (url.protocol !== "scoop-office:" || url.host !== "app" || url.username || url.password) return;
  const name = decodeURIComponent(url.pathname);
  if (!/^\/[A-Za-z0-9._/-]+$/.test(name) || name.split("/").some(piece => piece === "..")) return;
  const file = path.resolve(root, "." + name);
  if (file.startsWith(root + path.sep)) return file;
}

function exportName(filename) {
  if (typeof filename !== "string" || (!supported(filename) && !filename.endsWith(".png"))) {
    throw new Error("不支持的保存格式");
  }
  return filename.replace(/[\/\\:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+/, "_");
}

// Only the OS launch event / command line supplies paths. The renderer receives bytes.
async function readDocument(file) {
  if (!supported(file)) throw new Error("不支持的格式");
  const handle = await open(file, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > limit) throw new Error("文件不可用或超过 64 MiB");
    const bytes = new Uint8Array(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const result = await handle.read(bytes, offset);
      if (!result.bytesRead) throw new Error("读取过程中原文件已改变");
      offset += result.bytesRead;
    }
    return { name: path.basename(file), bytes };
  } finally {
    await handle.close();
  }
}
module.exports = { asset, exportName, readDocument, supported, extensions };
