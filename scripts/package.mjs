import { execFileSync as run } from "node:child_process";
import { mkdirSync, copyFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const platforms = {
  darwin: { build:["--mac","--universal"], exe:"mac-universal/Scoop Office.app/Contents/MacOS/Scoop Office" },
  win32: { build:["--win","--x64"], exe:"win-unpacked/Scoop Office.exe", formats:[".exe"] },
  linux: { build:["--linux","--x64"], exe:"linux-unpacked/scoop-office", formats:[".AppImage",".deb"] }
};
const platform = platforms[process.platform];
if (!platform) throw new Error("Unsupported desktop build platform");
const opts = {stdio:"inherit"};
run(process.execPath, ["scripts/icons.mjs"], opts);
run(process.execPath, ["node_modules/electron-builder/cli.js", "--config", "packaging/bundle.yml",
  "--publish", "never", ...platform.build], opts);

const smoke = [process.execPath, "tests/smoke.mjs", join("dist", platform.exe)];
if (process.platform === "linux" && !process.env.DISPLAY) smoke.unshift("xvfb-run", "-a");
run(smoke[0],smoke.slice(1),opts);
mkdirSync("artifacts", { recursive:true });
if (process.platform === "darwin") {
  const archs = run("lipo", ["-archs","dist/" + platform.exe], {encoding:"utf8"}).trim().split(/\s+/);
  if (!["arm64","x86_64"].every(arch => archs.includes(arch))) throw new Error("Incomplete Universal build");
  run("ditto", ["-c","-k","--keepParent","dist/mac-universal/Scoop Office.app","artifacts/macos-input.zip"],opts);
} else {
  for (const ext of platform.formats) {
    const files = readdirSync("dist").filter(x => x.startsWith("Scoop-Office-") && x.endsWith(ext));
    if (files.length !== 1) throw new Error("Expected one " + ext + " file");
    copyFileSync(join("dist", files[0]), join("artifacts", files[0]));
  }
}
