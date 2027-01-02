const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const bindings = {
  打开:"O", 保存:"S", 另存为:"Shift+S", 打印:"P", "导出 PDF":"Shift+P",
  起始页:"Shift+H", 导航窗格:"Shift+L", "AI 助手":"Shift+A", 协作:"Shift+K", 查找:"F",
  撤销:"Z", 重做:mac ? "Shift+Z" : "Y", 剪切:"X", 复制:"C", 粘贴:"V",
  加粗:"B", 斜体:"I", 下划线:"U", 全选:"A", 修订:"Shift+E", 链接:"K",
  "显示/隐藏编辑标记":"Shift+8", 批注:"Alt+M", 分页符:"Enter",
};

// Context labels can differ from ribbon labels and from one editor to the next.
const contextual = {
  text: { 收起导航窗格:"Shift+L", 清除格式:"Space" },
  sheet: { 选中数据区:"A", 清除内容:mac ? "Backspace":"Delete", 删除图表:mac ? "Backspace":"Delete",
    删除图片:mac ? "Backspace":"Delete", "编辑图表标题…":"F2" },
  slide: { 全选对象:"A", 新建幻灯片:mac ? "Shift+M":"M", 复制幻灯片:"D", 复制对象:"D", 删除对象:mac ? "Backspace":"Delete",
    置于顶层:"Shift+]", 置于底层:"Shift+[", 从头开始放映:"F5", 从当前页放映:"Shift+F5", editShape:"F2" }
};

export function commandHint(button, command, label = command, family = "") {
  const key = contextual[family]?.[command] || bindings[command];
  if (!key) return "";
  const parts = key.split("+");
  const last = parts.pop();
  const primary = !/^(F\d+|Backspace|Delete)$/.test(last);
  const code = [...(primary ? [mac ? "Meta" : "Control"] : []), ...parts, last].join("+");
  const name = mac && last === "Backspace" ? "⌫" : last;
  const hint = mac ? (parts.includes("Alt") ? "⌥" : "") + (parts.includes("Shift") ? "⇧" : "") +
    (primary ? "⌘" : "") + name : code.replace(/^Control\+/, "Ctrl+");
  button.title = label + " (" + hint + ")";
  button.setAttribute("aria-keyshortcuts", code);
  return hint;
}
