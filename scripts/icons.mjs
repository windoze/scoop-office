import { Resvg } from "@resvg/resvg-js";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const source = await readFile("app/web/web/mark.svg");
await mkdir("build/icons", { recursive:true });
for (const size of [16, 32, 48, 64, 128, 256, 512, 1024]) {
  const icon = new Resvg(source, { fitTo: { mode:"width", value:size } }).render().asPng();
  await writeFile("build/icons/" + size + "x" + size + ".png", icon);
  if (size === 512) await writeFile("packaging/icon.png", icon);
}
