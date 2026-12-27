# 多来源编辑与审批

宿主认证用户和服务，选中文档实例，授予范围和能力，串行调用编辑接口。模型可发出候选操作，最终是否批准由用户控制。这里的连接是进程内接口。网络层、持久化审计、账户认证和模型服务由集成方提供。

- [共享编辑协议和文字模型](https://github.com/scoop-lang/scoop-text/blob/fa768c48c881f493d1cd36fae6bdfd003e4aa201/docs/10-editor-transactions.md)负责依赖校验、历史、保存点和事件。
- [原生文字](../app/native/src/word/sources.scoop)、[工作簿](../app/native/src/sheet/sources.scoop)和[演示](../app/native/src/slides/history.scoop)是文档宿主适配器。调用方与键盘共用 UI 队列。
- 浏览器从当前发行目录的 [editor.mjs](../app/web/web/editor.mjs) 获取连接。宿主保留端口，按需转发数据。不要把 JS 模块、编辑器、worker、审批权限或整个端口交给不受信任的代码。相同来源页面内的脚本仍处于同一信任域。

## 文字

两端通过同一个[文字协作适配器](../app/collaboration/src)记录已生效的编辑。发布正文、提交版本和批准一条建议是三个独立动作。署名、引用和工作稿的关系见[协作试用指南](collaboration.md)。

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

使用稳定的 sheetId，可用 `sheets()` 核对。行和列从零开始，矩形两端都包含。样式编号必须已存在。仅改样式时使用 `kind: "keep"`。公式省略等号，缓存由引擎重算。可附加 `[{sheet, range}]` 声明其他依据。普通区域引用自动加入校验。动态引用可能需要整本工作簿授权。审批过程中工作簿被其他操作更新时可能返回 `Busy`。结构改变后应重读。批量写入一次撤销，图表使用更新后的源值。

## 演示

详见[操作与字段](presentations.md)。原生以稳定幻灯片和形状 ID 构造 PresentationPatch，网页使用 slide 和 shape 的 uid。两端都支持字段编辑、移动、排序、插入和移除，审批会重新验证原目标、读取依据和动画引用。网页创建限于受支持的文本、形状、线条和表格，外部媒体与任意嵌入载荷不通过结构接口导入。审批者端口的撤销与工作区撤销操作同一项，关闭提议者会取消未决提案。原生以 DeckSession.decide 表达用户审批，服务审批者通过独立 DeckPort 维护自己的撤销记录。

## 验收清单

| 编号 | 验证重点 | 回归入口 |
| --- | --- | --- |
| 01、02 | 可见文字与原文的映射、重复文本、字素、对象和批注边界 | [文字模型测试](https://github.com/scoop-lang/scoop-text/blob/fa768c48c881f493d1cd36fae6bdfd003e4aa201/examples/word-lite/tests/coauthor.scoop) |
| 03、04、05 | 依赖校验、统一提交和跨来源撤销、只读和实例失效 | [原生连接](../app/native/tests/sources.scoop) · [浏览器工作区](../app/web/tests/workspace.mjs) |
| 06、09、10 | 局部校对、组合输入、事件、两行标记和导出隔离 | [原生输入](../app/native/tests/word/editor.test.scoop) · [像素对照](../app/web/tests/ink.mjs) |
| 07、08 | 终态、审核事件、256 与 257 次提交 | [演示协议](../tests/slides.test.mjs) · [通用协议](https://github.com/scoop-lang/scoop-text/tree/fa768c48c881f493d1cd36fae6bdfd003e4aa201/src/scoop.document.editing/tests) |
| 11、12 | 整批预览、冲突失败、撤销、几何和授权图像 | [文字模型](https://github.com/scoop-lang/scoop-text/blob/fa768c48c881f493d1cd36fae6bdfd003e4aa201/examples/word-lite/tests/coauthor.scoop) · [工作区](../app/web/tests/workspace.mjs) |
| 13 | 区域、引用、溢出、合并、重算和结构失效 | [工作簿协议](https://github.com/scoop-lang/scoop-text/tree/fa768c48c881f493d1cd36fae6bdfd003e4aa201/src/scoop.office.editing/tests) · [宿主](../app/native/tests/sources.scoop) |
| 14 | 稳定对象标识、结构、效果引用、端口与工具栏历史 | [演示协议](../tests/slides.test.mjs) · [浏览器审批](../app/web/tests/presentation.mjs) |

历史与回执保留窗口有限，端口不承诺跨进程恢复。收到 Refresh、HistoryExpired、PreconditionFailed 或 Overlap 要重新读取并核查原结果。已有操作的回执不能被当成新文档的授权。
