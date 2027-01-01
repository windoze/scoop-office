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
await editor.open(file);
const pdf = editor.export("pdf");
await editor.destroy();
```

`mountOffice` 可传入 `signal` 取消挂载，接受 `pick`、`save`、`print`、`onTitle`、`onClose`、`onError` 等回调。默认使用浏览器文件选择器、下载和 PDF 预览。事件订阅 `editor.onChange(fn)` 返回取消函数。React 使用相同的控制器，详见[类型声明](../react/index.d.ts)与[示例](../react/example.tsx)。

Wasm 按实例分配堆和图形上下文。浏览器版在主线程完成格式转换和分页，大文件的打开和 PDF 导出会短暂占用主线程。默认窗口模式使用浏览器可用的图形后端。字体、系统菜单和文件权限仍由宿主决定。
