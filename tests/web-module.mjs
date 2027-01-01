// Import the same versioned module and compiled Wasm as the browser.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function webModule(name) {
  const index = pathToFileURL(resolve(process.env.OFFICE_WEB_ROOT || "build/web", "index.html"));
  const html = await readFile(index, "utf8");
  const path = html.match(/src="(\.\/releases\/[a-f0-9]{24}\/office\.mjs)"/)?.[1];
  if (!path) throw new Error("请先构建 Web 版 Scoop Office");
  return import(new URL("./" + name, new URL(path, index)));
}
