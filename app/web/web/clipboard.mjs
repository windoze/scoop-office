// Browser permission prompts may outlive the selection or even its tab.
// Copy to the system first. Only the unchanged owner may cut or paste.
export async function clipboardAction(action, { read, valid, cut, paste, notify }) {
  const shortcut = { 复制:"C", 剪切:"X", 粘贴:"V" }[action];
  const key = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
  const text = action === "粘贴" ? null : read();
  if (action !== "粘贴" && text == null) return;
  let value;
  try {
    if (action === "粘贴") value = await navigator.clipboard.readText();
    else await navigator.clipboard.writeText(text);
  } catch {
    notify(`浏览器无法访问剪贴板，请用 ${key}${shortcut} ${action}。`);
    return;
  }
  if (action === "复制") return;
  if (!valid()) return notify("选区或文档已改变，请重新操作。");
  if (action === "剪切") cut();
  else if (value) paste(value);
  else notify("剪贴板中没有可粘贴的文字。");
}
