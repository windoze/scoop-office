const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const bindings = {
  打开:"O", 保存:"S", 另存为:"Shift+S", 打印:"P", "导出 PDF":"Shift+P",
  起始页:"Shift+H", "AI 助手":"Shift+A", 协作:"Shift+K", 查找:"F",
  撤销:"Z", 重做:mac ? "Shift+Z" : "Y", 剪切:"X", 复制:"C", 粘贴:"V",
  加粗:"B", 斜体:"I", 下划线:"U", 全选:"A", 修订:"Shift+E", 链接:"K",
  批注:"Alt+M", 分页符:"Enter",
};

export function commandHint(button, command, label = command) {
  const key = bindings[command];
  if (!key) return;
  const hint = mac ? key.replace("Shift+", "⇧").replace("Alt+", "⌥").replace(/([A-Z]|Enter)$/, "⌘$1")
    : "Ctrl+" + key;
  button.title = label + " (" + hint + ")";
  button.setAttribute("aria-keyshortcuts", (mac ? "Meta+" : "Control+") + key);
}
