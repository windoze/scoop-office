const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { readFile, writeFile } = require("node:fs/promises");
const { readDocument } = require("./files.cjs");
const families = [["docx","doc","odt","wps"],["xlsx","xls","ods","et"],["pptx","ppt","odp","dps"]];
const extension = name => path.extname(name).slice(1).toLowerCase();

async function convert(root, input, output) {
  if (!input || !output) throw new Error("用法  --convert 输入文件 输出文件");
  const from = extension(input), to = extension(output);
  const family = families.find(group => group.includes(from));
  if (!family?.includes(to)) throw new Error("请指定同一类别的输入和输出格式");
  const { bytes } = await readDocument(input);
  const html = await readFile(path.join(root, "index.html"), "utf8");
  const entry = html.match(/src="\.\/(releases\/[a-f0-9]{24})\/editor\.mjs"/);
  if (!entry) throw new Error("缺少本地引擎");
  const { startEngine } = await import(pathToFileURL(path.join(root, entry[1], "engine.mjs")).href);
  const engine = await startEngine();
  try {
    let result;
    if (family === families[0]) {
      engine.run({ kind:"open", text:from, data:bytes });
      result = engine.run({ kind:"export", text:to });
    } else {
      const {source} = engine.run({ kind:"panelOpen", text:from, data:bytes });
      result = engine.run({ kind:"panelSave", text:to, data:source });
    }
    if (!result.bytes?.length) throw new Error("生成失败");
    await writeFile(output, result.bytes, { flag:"wx" });
  } finally { engine.close(); }
}
module.exports = { convert };
if (require.main === module) {
  convert(path.resolve(__dirname, "../build/web"), ...process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
