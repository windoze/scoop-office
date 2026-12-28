// Keep handles only for the lifetime of the opened document. An explicit
// download, a template, or another editor's document never becomes its target.
const stamp = file => ({ modified: file.lastModified, size: file.size });
const unchanged = (target, file) => target.modified === file.lastModified && target.size === file.size;

export function fileTarget(handle, file, ext) {
  if (!handle || handle.kind !== "file" || !handle.createWritable ||
      ["wpt", "dpt", "ett", "json"].includes(ext)) return;
  return { handle, ext, ...stamp(file) };
}

export async function chooseDocument(input, open, notify) {
  if (!globalThis.showOpenFilePicker) return input.click();
  try {
    const [handle] = await showOpenFilePicker({
      multiple:false, types:[{ description:"Office 文档", accept:{ "application/octet-stream":input.accept.split(",") } }]
    });
    if (handle) return open(await handle.getFile(), handle);
  } catch (error) {
    if (error.name === "AbortError") return;
    if (["NotAllowedError","SecurityError","TypeError","NotSupportedError"].includes(error.name)) {
      input.click();
    } else notify("无法打开文件。" + error.message);
  }
}

// Call from the gesture, before a potentially long conversion in a worker.
export async function destination(mode, original, name, ext) {
  if (mode === "download") return {};
  try {
    if (mode === "save-as" && globalThis.showSaveFilePicker) {
      const suffix = "." + ext;
      const handle = await showSaveFilePicker({
        suggestedName:name, excludeAcceptAllOption:true,
        types:[{ description:ext.toUpperCase(), accept:{ "application/octet-stream":[suffix] } }]
      });
      if (!handle.name.toLowerCase().endsWith(suffix))
        return { cancelled:true, message:"文件名应以 " + suffix + " 结尾，未写入文件。" };
      return { target: { handle, ext, ...stamp(await handle.getFile()) }, as:true };
    }
    if (mode === "write" && original) {
      const { handle } = original;
      const permission = { mode:"readwrite" };
      if (handle.queryPermission && await handle.queryPermission(permission) !== "granted") {
        if (!handle.requestPermission || await handle.requestPermission(permission) !== "granted")
          return { fallback:"没有原文件的写入权限" };
      }
      return { target:original };
    }
    return {};
  } catch (error) {
    if (error.name === "AbortError") return { cancelled:true };
    return { fallback:"无法获得文件写入权限" };
  }
}

export async function deliver(plan, name, blob, notify, download) {
  const target = plan.target;
  let reason = plan.fallback;
  if (target) {
    const { handle } = target;
    let stream;
    try {
      if (!unchanged(target, await handle.getFile())) reason = "文件已在外部更改";
      else {
        stream = await handle.createWritable();
        await stream.write(blob);
        await stream.close();
        stream = undefined;
        // A completed write is a save even if permission was revoked immediately afterwards.
        try { Object.assign(target, stamp(await handle.getFile())); }
        catch { target.modified = undefined; }
        notify("已保存 " + handle.name);
        return { saved:true, target };
      }
    } catch (error) {
      if (stream) { try { await stream.abort(); } catch {} }
      reason = "写入文件失败" + (error.message ? "（" + error.message + "）" : "");
    }
  }
  const saved = await download(name, blob, reason ? () => {} : notify);
  if (reason) notify(reason + "，已请求下载副本。原文件未更新。");
  return { saved:saved && !reason };
}
