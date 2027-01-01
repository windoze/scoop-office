# Scoop Office 编辑器

文档、表格、幻灯片共用一次挂载。每个 `OfficeEditor` 持有独立的工作区、历史、选区和待确认操作。切换工作区会保留其他类型的文稿。替换同类型文稿前，编辑器会提示处理未保存的改动。

## Scoop UI 宿主

[component.scoop](component.scoop) 是对外入口。当前通过 [stage_editor](../../scripts/editor_sources.py) 将组件源码和目标平台的服务编入同一个 Cone。原生与 Wasm 各自提供文件操作、菜单、字体、后台任务和打印支持。接入时可以参考 [原生宿主](../native/src/core/desktop.scoop) 和 [Canvas 宿主](../web/canvas/src/main.scoop)。

1. 在窗口连接后创建一个具有 `SkiaFonts` 的 `Studio`，调用 `createOfficeEditor(host, window, studio, wake, onClose)`。wake 把工作投递回对应的窗口事件循环，onClose 通知宿主处理关闭。
2. 把 `editor.view(key)` 放入组件树，或使用 `editor.root(scope)` 作为窗口根节点。一个实例同时只能挂在一个位置。事件路由应只向当前实例转交其窗口和焦点范围内的输入，并传递 `AboutToWait` 完成异步工作。
3. 调用 `open(name, bytes)` 打开内存文稿，使用 `state` 读取状态，使用 `setReadOnly` 限制全部工作区。文件名不会成为可覆盖的本地路径。
4. `exportBytes("docx")`、`exportBytes("xlsx")`、`exportBytes("pptx")` 和 `exportBytes("pdf")` 生成快照。保存会等待宿主结果，保存期间继续输入的内容仍标为未保存。
5. 移除视图后调用 `close()`，可以重复调用。嵌入会话会关闭自身持有的分页器。窗口、UiHost、Studio 和宿主创建的字体集合由宿主最后释放。关闭前由宿主检查 `state.unsaved`。

桌面应用用 `mountEditor` 连接系统多窗口、菜单和恢复流程。两条接入路径使用同一个 `OfficeEditor` 和 `SuiteRoot`。

## JavaScript 宿主

将运行时解压到站点，提供固定 CSS 尺寸的 Canvas，并使用支持 WasmGC 的浏览器。

```js
import { mountOffice } from "/scoop-office/office-editor.mjs";

const editor = await mountOffice(canvas, { onChange: updateSaveIndicator });
try {
  const state = await editor.open(file);
  if (!state.prompt) {
    const pdf = editor.export("pdf");
    // 使用导出的字节。
  }
} catch (error) {
  // 编辑器会自行展示文档错误。宿主负责提示读取和导出错误。
  if (!editor.state.information) console.error(error);
}
```

`mountOffice` 可传入 `signal` 取消挂载，接受 `pick`、`save`、`print`、`onTitle`、`onClose`、`onError` 等回调。默认使用浏览器文件选择器、下载和 PDF 预览。事件订阅 `editor.onChange(fn)` 返回取消函数。React 使用相同的控制器，详见[类型声明](../react/index.d.ts)与[示例](../react/example.tsx)。

Wasm 按实例分配堆和图形上下文。浏览器版在主线程完成格式转换和分页，大文件的打开和 PDF 导出会短暂占用主线程。默认窗口模式使用浏览器可用的图形后端。字体、系统菜单和文件权限仍由宿主决定。

## 打开失败与恢复

`busy` 覆盖读取、解码和首帧排版。宿主应保持画布可见并持续转发窗口事件。若需要用户确认放弃旧稿，`open` 会先返回带有 `prompt` 的状态，宿主可以等用户在画布中选择，或用 `confirm(false)` 取消。应用会在首帧成功后才记录最近文档和替换原文件的保存目标。

- 识别失败、损坏、加密、超限或暂不支持的内容会触发说明对话框。JavaScript 的 `open` 会拒绝本次请求，`state.information` 为真，`state.prompt` 提供原因。关闭说明后可以继续编辑或重新打开。拖放和文件选择器的异步错误通过 `onError` 通知宿主。
- 打开上限为 128 MiB，压缩包还有独立的展开限制。ODT 可以声明额外的列表样式。正文实际嵌套超过九级时，建议在来源应用减少层级后重试。
- ODT 嵌入对象和部分旧版图形无法按原格式完整保存。检测到这类内容或宏时，编辑器以副本打开并提醒保留原件。普通保存不会沿用原文件的目标。
- 保存失败或取消不会把当前修订标记为已保存。打印和导出要求完整排版，遇到错误不会输出空白占位页。卸载时调用 `await editor.destroy()`，运行时关闭后 `done` 给出结束状态。

底层类型和每个入口的效应行见 [scoop-text 异常契约](../../vendor/scoop-text/docs/office-errors.md)。可执行项目把 `unhandled-throw` 设为 `"error"`。窗口和工作线程在回调中单独处理错误，文件解码、布局和跨语言命令的出口使用空效应行约束。
