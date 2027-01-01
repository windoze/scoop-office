# 多来源编辑与审批

宿主认证用户和服务，选中文档实例，授予范围和能力，串行调用编辑接口。模型可发出候选操作，最终是否批准由用户控制。这里的连接是进程内接口。网络层、持久化审计、账户认证和模型服务由集成方提供。

- [共享编辑协议和文字模型](../vendor/scoop-text/docs/10-editor-transactions.md)负责依赖校验、历史、保存点和事件。
- [原生文字](../app/editor/word/sources.scoop)、[工作簿](../app/editor/sheet/sources.scoop)和[演示](../app/editor/slides/history.scoop)是文档宿主适配器。调用方与键盘共用 UI 队列。
- 原有 JS 事务接口使用发行目录的 `compat.html` 页面，从同目录的 [editor.mjs](../app/web/web/editor.mjs) 获取连接。宿主保留端口，按需转发数据。不要把 JS 模块、编辑器、worker、审批权限或整个端口交给不受信任的代码。相同来源页面内的脚本仍处于同一信任域。

## 文字

两端使用 [scoop.document.editor](../vendor/scoop-text/src/scoop.document.editor) 的 `Editor`。宿主通过 [EditorObserver](../app/collaboration/src/editor.scoop) 记录已生效的编辑。AI 在临时编辑器内试写时只收集变更，正式应用后才会记入协作历史。发布正文、提交版本和批准一条建议是三个独立动作。署名、引用和工作稿的关系见[协作试用指南](collaboration.md)。

建议模式支持在完整的普通标题或正文段落后追加多段正文。目标必须覆盖原段落，替换值由原段原文、换行和新段落构成。提案携带完整选区的严格快照作为唯一读取依据。批准前重新核对原文、结构和边界。该规则不适用于直接写入。

下面示例要求用户先选中一段包含唯一目标的文字。示例中的 `review` 只授权给宿主。实际集成时将建议编号、差异和可选的排版结果交给审核者，等用户明确选择后再调用决定函数。

```js
const port = await connectText({actor: "proofreader"}, {
  selection: true, suggest: true, review: true
})
const baseline = await port.snapshot()
const target = await port.find("步行空间")
if (!baseline.basis || !target.ref) throw Error(target.code || baseline.code)
const reads = [baseline.basis]
const writes = [{ref: target, text: "步行区域"}]
const diff = await port.preview(writes, reads)
if (diff.code !== "Preview") throw Error(diff.code)
const layout = await port.compare(writes, reads)
const draft = await port.suggest(1, writes, reads, "局部润色")
const decide = accepted => accepted ? port.acceptChecked(1, diff.revision) : port.reject(1)
```

文字连接可以用 `await port.setCursor(ref)` 在已授权引用的末端显示自己的光标，用 `await port.setCursor(null)` 隐藏。原生连接使用 `setCursor(Some(ref))` 和 `setCursor()`。只读连接也可以公布光标。这些操作不改变正文、本地选区或版本号。

授权可传 `selection: true`、模型 UTF-8 字节范围 `from, to` 或明确的 `document: true`。区域为左闭右开。读取结果有文档、任务和版本，`objects` 同时给出可见范围和原文范围。用 `visible(revision, from, to)` 转换可见文字的字节偏移。JavaScript 字符串下标使用 UTF-16，需要先转换。优先使用 `find` 和 `locate` 保存、重定位目标。目标引用仅在原任务有效。

固定选区排除两端新输入的文字，即使它原来正好覆盖全文。`document: true` 会跟随文首、文末和空文档的首次输入。`snapshot().basis` 对选区两端都敏感。`paragraph(ref)` 只在授权包含整个段落时返回段落依据。若审批时发现预览版本已变化，`acceptChecked` 返回 `Recheck`，建议仍待审核。重新核对范围、实际差异和版本后再决定。完整流程见[外部编辑来源接口](../app/web/web/text-sources.mjs)。

`since(revision)` 能区分范围外、范围内、触碰边界和无法判断，包含本任务的修改。`events` 按任务过滤回声，每个事件的 `ranges` 包含本次提交在授权内的所有变化。旧字段 `range` 只列第一处。要获取异步审批和过期通知，先调用 `await port.syncReviews()` 再读 `port.reviews(cursor)`。

`preview`、`compare`、`suggest` 和 `submit` 的写入数组后可以传入只读依据数组，例如摘要引用的其他段落目标。每一批的写入和依据都要重新定位。用多个批次表达可分别接受的建议。在任务中从 1 开始分配请求号。重试须使用同一个号码和同一内容。状态不明时先查 `status(n)`。审批推进单独的 `reviews(cursor)`，正文变化从 `events(revision)` 读取。事件流过滤当前任务自己的修改，避免反复处理同一段文字。取消使用 `cancel()`。

`geometry(ref)` 和 `compare(writes, reads)` 在排版 worker 中返回与版本对应的逻辑坐标和页数，页索引从零开始。只使用匹配当前文档、版本和渲染代次的结果。检查 `complete` 和 `preview`，几何告警只能提示可能的问题。按需调用 `image(ref, page)` 可取得独立排版的授权摘录 PNG，页码相对于摘录。它会舍弃原页眉、浮图、边注、跨行表格结构和相邻文字，不能据此还原原页位置。原生使用同一个 `storyGeometry`、`compareLayout` 和 `excerptPng`。

## 工作簿

```js
const book = connectWorkbook({actor: "planner"}, {
  suggest: true, review: true,
  scope: [{sheet: 1, range: [2, 1, 13, 3]}]
})
const base = book.read({sheet: 1, range: [2, 2, 2, 2]})
const writes = [
  {sheet: 1, row: 11, column: 1, kind: "formula", value: "C3*2", style: 2},
  {sheet: 1, row: 11, column: 2, kind: "text", value: "已复核"}
]
const candidate = await book.preview(base.revision, writes)
if (candidate.code === "Preview") await book.suggest(1, base.revision, writes)
```

桌面与网页共用 [WorkbookPort](../vendor/scoop-text/src/scoop.office.editing/src/workbook_port.scoop) 和 [WorkbookEdits](../vendor/scoop-text/src/scoop.office.editing/src/workbook.scoop)。网页同步连接、读取和查询状态，预览、提交与审批返回 Promise。使用 `sheets()` 返回的稳定标识 `uid` 作为 `sheet`。行列从零开始，矩形包含两端。仅改样式时使用 `kind: "keep"` 和已有样式编号。公式省略等号，由引擎重算。

**授权与校验**　每笔操作最多写入 50,000 格，读取依据最多 50,000 个区域。公式引用自动加入读取依据，调用方可在写入列表后另传 `[{sheet, range}]`。每个目标和依据都须落在授权范围内。动态引用可能需要整本工作簿授权。显式越权返回 `NoPermission`。公式引用越权时网页沿用 `Forbidden`，桌面沿用 `NoPermission`。重复写入同一格、修改合并区域的非首格或覆盖溢出子格会使整批失败。指定的样式在原读取修订中就须存在。若撤销后同一编号被其他格式复用，审批会提示重新读取。

**请求与重试**　每个端口从 1 开始顺序编号。`preview`、权限拒绝与网页的 `Busy` 不消耗编号。直接写入用 `submit`，送审用 `suggest`。按原编号、原基线修订号、相同操作和有序读写列表重试，会得到标有 `replayed` 的回执，不会重复写入。改用同一编号提交其他内容返回 `ReusedSequence`，跳号返回 `SequenceGap`。端口至多保留 256 份回执，优先淘汰最早的终态。重试已淘汰编号返回 `ReceiptExpired`，队列全部在审时新提交返回 `QueueFull`。

**审批与过期**　端口保留最近 8 个不同的读取修订。建议进入 `PendingReview` 后单独保留基线。可以同步查询 `book.status(1)`，用 `await book.accept(1)` 或 `await book.reject(1)` 决定。接受时按当前本地时间重新计算，并核对原写入目标和读取依据。相关值变动会返回 `Refresh`，原因为 `PreconditionFailed`。每次编辑、撤销和重做都增加修订号。相隔 256 次修改仍可审批，超过 256 次或遇到排序、合并、行列调整等结构变化时，建议转为 `Refresh`，原因为 `HistoryExpired`。此时请重新读取后提交新请求。整稿替换会断开旧端口。

**撤销**　接受建议后，整批写入可一次撤销。其他来源直接写入不会进入本地撤销栈。若撤销或重做会覆盖外部修改、删除外部写入所用的样式，或跨越结构变化，该方向的历史会在冲突处截断。仍能安全执行的近期操作保留。比如外部来源改写 A10 后，用户仍可撤销和重做后来对 B10 的独立编辑。

## 演示

桌面与网页使用同一套 [PresentationPatch 和 PresentationEdits](../vendor/scoop-text/src/scoop.office.editing/src/presentation.scoop) 校验、合并和撤销事务。网页的 [Wasm 会话](../app/web/panels/src/presentation.scoop) 在当前页面同步执行。`connectPresentation` 仍同步返回端口，调用方继续使用 `slide` 和 `shape` 的 `uid`。浏览器保留授权范围、媒体索引和界面对象。结构写入只能创建支持的文字、形状、线条和表格，不能导入外部媒体或任意嵌入数据。

每次审批重新验证写入目标、读取依据、节的连续性和动画引用。提议者关闭端口会取消其未决提案。网页审批者和工具栏共用同一次撤销，关闭审批者后工具栏仍能撤销已接受的建议。原生用户通过 `DeckSession.decide` 审批，操作进入本地撤销历史。原生服务使用独立 `DeckPort` 审批时，由该端口负责撤销。详见[演示操作与字段](presentations.md)。

## 验收清单

| 编号 | 验证重点 | 回归入口 |
| --- | --- | --- |
| 01、02 | 可见文字与原文的映射、重复文本、字素、对象和批注边界 | [文字模型测试](../vendor/scoop-text/examples/word-lite/tests/coauthor.scoop) |
| 03、04、05 | 依赖校验、统一提交和跨来源撤销、只读和实例失效 | [原生连接](../app/native/tests/sources.scoop) · [浏览器工作区](../app/web/tests/workspace.mjs) |
| 06、09、10 | 局部校对、组合输入、事件、两行标记和导出隔离 | [原生输入](../app/native/tests/word/editor.test.scoop) · [像素对照](../app/web/tests/ink.mjs) |
| 07、08 | 终态、审核事件、256 与 257 次提交 | [演示协议](../tests/slides.test.mjs) · [通用协议](../vendor/scoop-text/src/scoop.document.editing/tests) |
| 11、12 | 整批预览、冲突失败、撤销、几何和授权图像 | [文字模型](../vendor/scoop-text/examples/word-lite/tests/coauthor.scoop) · [工作区](../app/web/tests/workspace.mjs) |
| 13 | 区域、公式引用、溢出和合并、跨日重算、审批过期和跨来源撤销 | [共享事务](../vendor/scoop-text/src/scoop.office.editing/tests/workbook_cells.scoop) · [桌面](../app/native/tests/sheet/revisions.scoop) · [Wasm](../app/web/tests/calculate.mjs) · [浏览器](../app/web/tests/sheet-drag.mjs) |
| 14 | 稳定对象标识、跨节拖动、效果引用、端口与工具栏历史 | [共用数据](../app/native/tests/slides/transactions.json) · [桌面会话](../app/native/tests/slides/transactions.scoop) · [网页协议](../tests/slides.test.mjs) · [浏览器审批](../app/web/tests/presentation.mjs) |

历史与回执保留窗口有限，端口不承诺跨进程恢复。收到 Refresh、HistoryExpired、PreconditionFailed 或 Overlap 要重新读取并核查原结果。已有操作的回执不能被当成新文档的授权。
