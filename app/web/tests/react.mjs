import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

export async function reactEditor(page, home, runtime) {
  const source = await build({
    stdin:{
      resolveDir:fileURLToPath(new URL("../../react/", import.meta.url)),
      contents:`
        import { StrictMode, createElement as h, createRef, useLayoutEffect } from "react";
        import { createRoot } from "react-dom/client";
        import { ScoopOfficeEditor } from "./index.mjs";
        const root = createRoot(document.querySelector("main"));
        const ref = createRef();
        const changes = [];
        const ready = [];
        function Replacement() {
          // A host can resize its workspace in the same commit that removes
          // the editor. The old window must already have stopped measuring.
          useLayoutEffect(() => { window.dispatchEvent(new Event("resize")); }, []);
          return null;
        }
        function render(props = {}) {
          root.render(h(StrictMode, null, props.hide ? h(Replacement) : h(ScoopOfficeEditor, {
            src:${JSON.stringify(runtime)}, initialKind:"word", ref, style:{height:"80vh"},
            onReady:editor => ready.push(editor),
            onError:error => { throw error; },
            onChange:state => changes.push(state), ...props,
          })));
        }
        window.host = { root, ref, changes, ready, render };
        render();
      `,
    },
    write:false, bundle:true, format:"esm", define:{"process.env.NODE_ENV":'"development"'},
  });
  const url = home + "?react";
  await page.route(url, route => route.fulfill({
    contentType:"text/html", body:'<!doctype html><main></main><script type="module" src="/react-test.mjs"></script>',
  }));
  await page.route("**/react-test.mjs", route => route.fulfill({
    contentType:"text/javascript", body:source.outputFiles[0].text,
  }));
  await page.goto(url);
  const wait = fn => page.waitForFunction(fn, null, {timeout:30000});
  await wait(() => window.host?.ready.length === 1);
  assert.equal(await page.locator("canvas").count(), 1);
  assert(await page.evaluate(() => host.ref.current === host.ready[0] && host.ref.current.state.kind === "word"));
  await page.evaluate(() => {
    host.bytes = host.ref.current.export("docx");
    host.render({ document:{name:"one.docx", data:host.bytes}, readOnly:true });
  });
  await wait(() => host.ref.current.state.name === "one.docx" && host.ref.current.state.readOnly);
  const id = await page.evaluate(() => {
    const editor = host.ref.current;
    host.render({
      readOnly:false, document:{name:"one.docx", data:host.bytes},
      onPrint:pdf => { host.pdf = new TextDecoder().decode(pdf.subarray(0,4)); },
      onChange:state => { host.changed = !state.readOnly; },
    });
    return editor.state.id;
  });
  await wait(() => host.changed);
  assert.equal(await page.evaluate(() => host.ref.current.state.id), id);
  await page.evaluate(() => host.ref.current.print());
  await wait(() => host.pdf === "%PDF");
  assert.equal(await page.evaluate(() => host.ready.length), 1);
  await page.evaluate(() => host.render({hide:true}));
  await wait(() => !host.ref.current && !document.querySelector("canvas"));
  assert.equal(await page.evaluate(() => host.ready[0].done), 0);
  await page.evaluate(() => host.render({initialKind:"slides"}));
  await wait(() => host.ready.length === 2);
  assert.equal(await page.evaluate(() => host.ref.current.state.kind), "slides");
  await page.evaluate(() => host.root.unmount());
  assert.equal(await page.evaluate(() => host.ready[1].done), 0);
  assert.equal(await page.locator("canvas").count(), 0);
  console.log("Verified React Strict Mode, ref, document and callback updates, cleanup and remount");
}
