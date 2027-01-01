# Scoop Office React 组件

在 React 18 或更高版本中嵌入文档、表格、幻灯片编辑器。每个组件拥有独立的 Canvas、Wasm 实例、操作历史和选区。支持服务端渲染，浏览器挂载并取得可用尺寸后才加载编辑器。

## 安装

在 Scoop Office 源码目录运行 `python3 app/web/build.py build/web` 和 `python3 scripts/package-editor.py`，从 `dist/editor` 取出两个文件。也可以直接使用已经配套构建好的两个文件。

1. 在 React 项目安装本地包 `npm install ./scoop-office-react-0.1.0.tgz`。
2. 把 `scoop-office-runtime.zip` 解压到静态文件目录，例如 Vite 的 `public/`。确认浏览器能访问 `/scoop-office/office-editor.mjs`。保留内部目录结构，服务器需按 `application/wasm` 提供 Wasm，按 JavaScript 提供 `.mjs`。使用支持 WasmGC 的现代浏览器。
3. 导入组件。自定义部署路径时传入 `src`，指向可信的 `office-editor.mjs`。适配包不包含 React 和 Wasm 资源。

```tsx
import { useRef } from "react";
import { ScoopOfficeEditor, type OfficeEditorHandle } from "@scoop-office/react";

export function Workspace({ file }: { file?: File }) {
  const editor = useRef<OfficeEditorHandle>(null);
  return <>
    <button onClick={() => editor.current?.print()}>打印</button>
    <ScoopOfficeEditor ref={editor} document={file} initialKind="word"
      style={{ height: "80vh" }} onError={console.error} />
  </>;
}
```

## 组件约定

- `document` 可传入浏览器的 File，或 `{ name, data }`。data 支持 Blob、ArrayBuffer、Uint8Array，最大 128 MiB。使用稳定的数据引用，换文件时替换引用。遇到同类文稿的未保存修改会由编辑器确认。清空属性不会主动丢弃文稿。
- 未传文稿时，`initialKind` 可选 `home`、`word`、`sheet`、`slides`。默认显示起始页。调整 `readOnly` 会作用于当前实例的所有工作区。只读控制编辑交互，宿主负责访问权限。
- `onReady(editor)` 后可以用 ref 调用 `open(file)`、`newDocument(kind)`、`switchTo(kind)`、`save()`、`print()`。同步 `export()` 返回对应的 DOCX、XLSX 或 PPTX 字节，`export("pdf")` 返回 PDF。导出不会改变保存点。
- `onChange(state)` 通知状态变化。`dirty` 对应当前稿，`unsaved` 覆盖整个实例，`busy` 表示操作进行中。保存按钮触发保存请求，可用 `pick(name, accept)` 接管选择文件和另存命名。打开时 name 为空，返回 File。另存时返回文件名。返回 null 取消。
- `onSave(name, bytes)` 可异步写入存储。成功后返回 true 或正常结束，失败返回 false 或抛错。默认交由浏览器处理文件。`onPrint(pdf)` 可接管 PDF 打印。完整类型见 `index.d.ts`。
- 默认宽度 100%，高度 600px。组件随容器缩放。改变 `src`、`renderer` 或 React key 会创建新实例。卸载会直接释放内存，宿主应在导航或卸载前检查 `state.unsaved` 并完成保存。
