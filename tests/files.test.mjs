import {test} from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdtemp, writeFile, truncate, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { asset, exportName, readDocument, supported } from "../desktop/files.cjs";

test("desktop serves only installed resources", () => {
  const root = resolve("build/web");
  assert.equal(asset(root, "scoop-office://app/releases/a/app.wasm"),resolve(root, "releases/a/app.wasm"));
  for (const bad of ["https://app/index.html","scoop-office://else/index.html","scoop-office://app/..%2fsecret",
    "scoop-office://app/a%5c..%5c..%5csecret","scoop-office://app/dir%00", "scoop-office://user@app/file"]) {
    assert.equal(asset(root, bad),undefined);
  }
});

test("filter and sanitize document names", () => {
  assert.equal(exportName("测试:副本.xlsx"),"测试_副本.xlsx");
  assert.equal(supported("Example.ODP"), true);
  assert.throws(() => exportName("note.doc.exe"));
  assert.throws(() => exportName("note"));
});

test("desktop open hands bytes to the renderer and enforces the file size limit", async () => {
  const dir = await mkdtemp(resolve(tmpdir(),"scoop-file-"));
  try {
    const name = resolve(dir,"sample.docx");
    await writeFile(name,"document");
    const doc = await readDocument(name);
    assert.equal(doc.name, "sample.docx");
    assert.equal(new TextDecoder().decode(doc.bytes),"document");
    await truncate(name,64*1024*1024+1);
    await assert.rejects(readDocument(name),/64 MiB/);
  } finally { await rm(dir,{force:true,recursive:true}); }
});
