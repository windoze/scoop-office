# 编辑器职责与验收

修改文档内容时，先判断规则是否依赖窗口或浏览器。给定同一份文档、编辑命令、来源和时间，两端应得出相同的内容与冲突判断。[共享编辑器](../app/editor) 处理命中测试、输入法编辑、选区、工具栏和快捷键。宿主连接系统输入、窗口生命周期和文件访问。

## 审阅项与代码入口

| 审阅项 | 共用实现 | 留给 Office 和宿主的部分 |
| --- | --- | --- |
| 版本、撤销、保存点 | [文档编辑库](../vendor/scoop-text/src/scoop.document.editing) 管理来源、提交、固定引用、快照与编辑会话。文字以富文档记账，表格和演示使用 `SnapshotHistory` | [文字协作](../app/collaboration/src) 和 [工作稿](../app/workspace) 负责署名显示、定位、封装和恢复。恢复产生一笔可撤销的编辑。运行期撤销栈、模型配置和聊天记录均不随工作稿保存 |
| 拖放 | 文字编辑库处理选区与富文本。工作簿库处理重叠区域、合并单元格、溢出和引用移位。演示库处理页面、分节与对象坐标 | 原生复用窗口的拖放路由，Web 使用浏览器事件。Office 按文件类型和落点决定打开或插入，图片解码完成后复核原文档和目标 |
| 文字编辑器 | [scoop.document.editor](../vendor/scoop-text/src/scoop.document.editor) 提供 `Story`、`Editor`、批量编辑、结构校验、阅读锚点和文件交换。Word Lite 示例和 Office 都通过包依赖调用 | [Office 的观察者](../app/collaboration/src/editor.scoop) 在提交时记录署名，在替换文档时重建服务。AI 的临时草稿独立收集变更。模板、词典、系统字体和后台分页由宿主提供 |
| 工作簿 | [scoop.office.xlsx](../vendor/scoop-text/src/scoop.office.xlsx) 承担单元格格式、日期、计算及公式移位。[scoop.office.editing](../vendor/scoop-text/src/scoop.office.editing) 的 `WorkbookCells`、`WorkbookEdits` 和 `WorkbookPort` 负责输入、填充、排序、审批、过期及冲突判断 | 宿主为同一事务提供一次本地时间，管理选区、公式栏和绘制。Web 只在文档实例、修订号和时间都相符时复用计算结果 |
| 演示 | [scoop.office.pptx](../vendor/scoop-text/src/scoop.office.pptx) 处理稳定编号、分节和动画引用。两端用 `PresentationPatch`、`PresentationEdits` 与 `EditSession` 处理事务、审批和按来源撤销 | 缩略图、手势和选区由共享组件处理。浏览器[放映播放](../app/web/web/slide-player.mjs)独立于编辑。保留原生审批者独立撤销、网页审批票据与工具栏共用撤销的已有约定 |
| 打印 | [共用页面生成](../app/shared) 决定表格分页和演示可见页。macOS 将 PDF 快照交给 `scoop.printing` 与 `scoop.printing.ui` | Windows 与 Linux 保留逐页绘制，避免强制整稿转 PDF。鸿蒙沿用系统打印，网页使用 PDF 预览 |
| 异步与文件 | [窗口任务](../app/native/src/core/jobs.scoop) 复用 `scoop.window.asyncio` 应用作用域，应用退出时取消子任务 | 阻塞文件操作与重排留在后台。桌面和鸿蒙根据平台文件授权选择原子替换或单文件写入 |
| 模型协议 | [scoop.llm.compat](../app/assistant/scoop.llm.compat) 独立于文档，复用 `scoop.llm.client` 的协议与历史回放。校验流式工具调用的完整性、ID 和参数。浏览器和原生共用地址测试样本 | [Office 助手](../app/assistant/client.scoop) 负责轮次、凭据使用、工具调度与取消。工具能力和会话服务留在应用 |
| 界面资源 | [共用模板和绘制](../app/shared) 与 [Lucide 路径](../app/assets/lucide.json) 由两端构建消费。表格绘制通过 `SheetGraphics` 使用布局、渲染和图片资源 | 工具栏、菜单、窗口和手势各自实现。现有 UI 图标包只覆盖部分命令，保留一份完整图标源 |

## 构建边界

[原生构建](../scripts/native.py) 与 [Web 构建](../app/web/build.py) 均不复制示例程序的源文件，也不应用编辑器补丁。原生打包用 Office 自带的《风起五丈原》设问稿生成 DOCX，转换成 ODT 并检查标题。浏览器回归仍读取上游的 DOCX 测试文件。

Web 的[同步 Wasm 适配器](../app/web/panels) 执行表格和演示编辑，保留原有端口的同步返回值。[共用编解码](../app/web/common) 供适配器和后台引擎使用。大文件、分页、公式重算与保存由后台引擎处理。模型请求在独立 Worker 中执行。新增同步模块有额外下载和初始化开销。

## 工作稿兼容性

- `.sheetlite` 与 `.slidelite` 都读 v1、v2 和 v3。没有可复用数据时仍写 v2。共享了与当前稿完全相同的内容或连续片段时写 v3。旧客户端无法打开 v3。这里的版本号只标识文件内部结构。
- 每版只引用当前稿中的一段字节，其余内容独立保存。还原任一版本都无需先重放其他历史。读取时校验索引、长度、总量和各版本能否实际打开。保存时仍按还原后的大小计入上限。
- [演示媒体回归](../app/web/tests/revision-media.mjs) 对同一张图片交替署名修改备注 12 次，核对 13 个版本的文字和图片字节。本机同一工作稿从 642,393 字节降至 82,164 字节。图片变化、多个分散的媒体和没有可复用片段的文件不会得到同样的压缩收益。
- 普通 DOCX、XLSX、PPTX 等导出保留当前内容，去掉 Scoop 协作历史。需要继续追溯时请保留工作稿。

## 验收入口

- [编辑会话和审批用例](editor-transactions.md) 覆盖跨来源撤销、结构变化、样式编号复用、跨午夜重算、跨节拖动、动画和 256/257 条事件边界。
- [原生工作稿用例](../app/native/tests/workspace.scoop) 验证旧稿、损坏输入、署名与恢复。[文字编辑库测试](../vendor/scoop-text/src/scoop.document.editor/tests) 验证提交事件、锚点、标题输入和富文本。
- 依照 [README 构建步骤](../README.md) 先生成 Web 站点，再运行 `npm test`、`npm run check -- --all-pages` 和 `npm run browser`。测试使用实际 Wasm 模块，模型回复由测试服务提供。
