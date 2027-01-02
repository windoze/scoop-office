"use client";

import { createElement, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

const useHostLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Load the actual browser release next to its own Wasm and font resources.
// Resolving this path at runtime keeps SSR and the React bundle free of Wasm.
async function runtime(src) {
  const url = new URL(src, document.baseURI).href;
  return import(/* webpackIgnore: true */ /* @vite-ignore */ url);
}

function openDocument(editor, source) {
  return source instanceof File ? editor.open(source) : editor.open(source.name, source.data);
}

function errorHandler(props, error) {
  const notify = props.current.onError ?? console.error;
  return Promise.resolve().then(() => notify(error)).catch(reason => console.error(reason));
}

/** The canvas belongs to the effect, not to a render. Strict Mode can
 * dispose a pending import and remount without reusing a live WebGL context. */
export const ScoopOfficeEditor = forwardRef(function ScoopOfficeEditor({
  src = "/scoop-office/office-editor.mjs", renderer = "auto",
  initialKind = "home", document: source, readOnly = false,
  onReady, onChange, onError, onTitle, onClose, onSave, onPrint, pick,
  className, style, label = "Scoop Office 编辑器",
}, ref) {
  const container = useRef(null);
  const latest = useRef({});
  const [session, setSession] = useState(null);
  useImperativeHandle(ref, () => session?.editor ?? null, [session]);

  useHostLayoutEffect(() => {
    latest.current = { initialKind, source, readOnly, onReady, onChange, onError, onTitle,
      onClose, onSave, onPrint, pick, label };
  });

  // Retire the window before React detaches the host. A resize between DOM
  // removal and passive cleanup would measure a canvas with no computed style.
  useHostLayoutEffect(() => {
    const host = container.current;
    const canvas = host.ownerDocument.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", latest.current.label);
    canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none";
    host.append(canvas);
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const report = error => { if (!signal.aborted) errorHandler(latest, error); };
    const forward = key => (...args) => {
      if (!signal.aborted) return latest.current[key]?.(...args);
    };
    let started = false;
    let active;
    async function connect() {
      if (started || !canvas.clientWidth || !canvas.clientHeight || signal.aborted) return;
      started = true;
      observer.disconnect();
      const { mountOffice } = await runtime(src);
      if (signal.aborted) return;
      const editor = await mountOffice(canvas, {
        renderer, signal, readOnly:latest.current.readOnly,
        onChange:forward("onChange"), onTitle:forward("onTitle"), onError:report,
        onClose:forward("onClose"),
        // Getters let a parent replace a callback without remounting the editor.
        get save() { return latest.current.onSave; },
        get print() { return latest.current.onPrint; },
        get pick() { return latest.current.pick; },
      });
      if (signal.aborted) { await editor.destroy(); return; }
      active = { editor, source:undefined, disposed:false, chain:Promise.resolve() };
      editor.done.then(code => {
        if (code) report(new Error("编辑器已停止 (" + code + ")"));
      }, report).finally(() => {
        active.disposed = true;
        if (!signal.aborted) setSession(current => current === active ? null : current);
      });
      const initial = latest.current;
      if (!initial.source && initial.initialKind !== "home") editor.newDocument(initial.initialKind);
      editor.setReadOnly(initial.readOnly);
      setSession(active);
    }
    const observer = new ResizeObserver(() => connect().catch(report));
    observer.observe(canvas);
    connect().catch(report);
    return () => {
      observer.disconnect();
      if (active) active.disposed = true;
      lifetime.abort();
      canvas.remove();
      setSession(null);
    };
  }, [src, renderer]);

  useEffect(() => {
    container.current.querySelector("canvas")?.setAttribute("aria-label", label);
  }, [label]);
  useEffect(() => {
    if (!session || session.disposed) return;
    try { session.editor.setReadOnly(readOnly); }
    catch (error) { errorHandler(latest, error); }
  }, [session, readOnly]);

  // Serialize prop changes and skip superseded inputs. A plain rerender
  // with the same bytes must never replace the user's in-progress edits.
  const name = source?.name;
  const data = source?.data ?? source;
  useEffect(() => {
    if (!session || session.disposed) return;
    let stale = false;
    const next = latest.current.source;
    session.chain = session.chain.then(async () => {
      if (stale || session.disposed) return;
      if (next && (session.source?.name !== name || session.data !== data)) {
        await openDocument(session.editor, next);
      }
      session.source = next;
      session.data = data;
      if (!stale && !session.disposed && !session.ready) {
        session.ready = true;
        await latest.current.onReady?.(session.editor);
      }
    }).catch(error => {
      if (!stale && !session.disposed) errorHandler(latest, error);
    });
    return () => { stale = true; };
  }, [session, name, data]);
  return createElement("div", { ref:container, className, style:{ width:"100%", height:600, ...style } });
});
