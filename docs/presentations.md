# 编辑和放映演示文稿

从起始页新建演示文稿，单击首页的标题或副标题虚线框即可输入。清空文字并退出编辑后，提示会重新出现。提示和虚线只在编辑画布上显示，放映、打印和导出时不会出现。保存为 `.slidelite` 可以保留协作版本、署名和引用。需要与其他演示软件交换文件时，可另存 PPTX。

| 操作 | 用法 |
| --- | --- |
| 新增页 | 点「新建页」在当前页后插入「标题和内容」。点旁边的下拉箭头预览并选择其他版式。用方向键移动，按回车插入，按 Esc 收起。单击「图片与标题」中的图片框可以选图。 |
| 组织章节 | 在「幻灯片」中，从当前页新建节。可重命名、按整节上移或下移，移除节时保留页。点左侧节标题可以折叠和展开，不影响其他参与者。 |
| 拖动页面 | 将缩略图拖到另一页的前半部或后半部，在该页之前或之后插入。跨节移动时，被拖动的页加入目标页所在节。相邻两页之间的拖放也可能只改变分节。 |
| 拖入内容 | 将文字或支持的图片拖到当前页，编辑器以落点为对象中心，靠近边缘时把对象移回页内。一次撤销即可移除新对象。 |
| 形状和文字 | 在原生端「插入」或网页端「对象」中选择「圆角矩形」。双击形状输入文字。在原生端「开始」或网页上方工具栏中选择居左、居中、居右或两端对齐。 |
| 对象多选 | 按住 Shift 依次点选对象，可在选区内对齐、等间距分布或统一尺寸。分布至少需要三个对象，调整后保留动画目标和图层顺序。 |
| 表格 | 单击单元格后，在「表格」中编辑文字、字色、字体、字号、填充、边框、对齐、行高和列宽。可切换首行、首列、末行、末列和带状行列。在合并区域左上角指定行列数，桌面端输入 `2x3` 表示两行三列。拆分可恢复被覆盖的内容。 |
| 母版 | 在「母版」选择或新建母版与版式。网页端使用下拉列表，桌面端用「上一项」及名称按钮切换。可更名、复制、编辑模板背景与对象、增删占位符。选中版式后点「应用版式」。若要删除正在使用的版式，先把相应页面改到其他版式。 |
| 组合 | 选中组合后，在「图表」的组内对象中选择成员，编辑位置、尺寸、文字、旋转和翻转。组合支持嵌套，成员坐标相对于所在组合。 |
| 线条 | 选中线条、连接符或形状后，在桌面版的「对象」里打开「线条样式」。网页版直接在「对象」下选择。可调粗细、虚线、两端箭头、端帽、连接、复合线、对齐和填充。 |
| SmartArt | 两端均可在「图表」中插入 SmartArt、编辑大纲、切换布局、反向和调色。布局选择器按类别列出 167 个 PowerPoint 布局和兼容旧文件的纵向流程。每行一个节点，行首每个 Tab 增加一级。对顶层数量有限制的布局，增加同级节点超过上限时会同时存入扩展排列，恢复到允许数目后继续使用原始布局。桌面版双击图示进入大纲，用 ⌘/Ctrl + Enter 确认，右键节点可增删、升降级、移动或添加助理。网页版修改「SmartArt 大纲」后点到输入框外生效。 |
| 图表 | 在「图表」插入图表或选中已有图表，设置标题、类型和数据。首行写系列名，首列写类别，Tab 分列。网页端点「更新数据」，桌面端按 ⌘/Ctrl + Enter 提交。 |
| 备注页 | 在「备注页」分别设置备注母版与本页页码，调整位置、字号、颜色和显隐。下载为 PPTX 后，页码保存为可随页序更新的字段。 |
| 设计 | 选择主题会应用到全稿。为当前页切换版式可调整已有内容的位置，补齐缺少的占位框，保留多出的文字和图形。 |
| 切换 | 可选无、切入、淡化、推进、擦除、覆盖、揭开或溶解。推进和擦除支持四个方向，覆盖和揭开还支持四个对角方向。可调节效果时长、单击和定时换页，将设置应用到全部页面。 |
| 动画 | 先选对象，再添加出现、淡化、飞入、擦除或缩放效果。选中一条效果可设为退出动画，调整顺序、时长、延迟或删除。开始方式有单击时、与上一动画同时、上一动画之后。 |
| 放映 | F5 从头开始，Shift + F5 从当前页开始，也可用功能区按钮。方向键逐步播放或返回，自动跳过隐藏页。B 暂时黑屏，N 显示或隐藏本页备注，Esc 回到编辑或只读视图。备注显示在同一个画面上，投影时观众也能看到。 |

只读模式仍可放映。播放进度和黑屏属于本机视图状态，不会写入文档历史。放映期间收到的新备注不会重新触发已播放的动画。切换和动画的时长按毫秒保存。网页的[放映控制器](../app/web/web/slide-player.mjs)记录当前动画组和暂停时间，使用两端共用的时间线计算各效果的开始时刻。网页端的动画依赖浏览器 Web Animations 支持，系统可能限制进入全屏。

桌面版的线条样式按钮可轮换选项。粗细用磅，不透明度从 0 到 1。选择预设以外的样式时，可以直接填写以下值。

| 设置 | 输入示例 | 效果 |
| --- | --- | --- |
| 自定义虚线 | `8 3 1 3` | 线段和空白交替重复，长度依次为线宽的 8、3、1、3 倍。 |
| 起点尺寸、终点尺寸 | `sm lg` | 箭头宽度小、长度大。两项均可选 `sm`、`med`、`lg`。起点、终点按绘制方向区分。 |
| 渐变 | `45 FF0000 FFD400` | 从红到黄的 45 度线性渐变。将角度换为 `radial` 可设为径向渐变，色值后可加 `/位置/不透明度`，两项都用 0 到 1。 |
| 图案 | `diagCross 0088CC FFFFFF` | 蓝色斜交叉线，白底。网页版可从「图案类型」中选择。 |

内置版式有标题幻灯片、标题和内容、节标题、两栏内容、比较、仅标题、空白、内容与标题、图片与标题、标题和竖排文字、竖排标题与文本。两种竖排版式通过旋转文本框实现，汉字会随框旋转。

PPTX 读写覆盖上表中的演示效果。改写混排文字会保留不同范围的格式，PPTX 保存母版和版式、普通背景图片、组合变换、嵌入图表及表格样式 ID。改动图表数据会重建内嵌工作表，原工作簿中的公式和其他工作表不会保留。[SmartArt](../vendor/scoop-text/src/scoop.office.smartart/README.md) 优先显示原稿缓存。更改结构时，图示库会读取文档中的布局定义并按新大纲重新计算坐标。桌面版在切换布局时也能读取本机 PowerPoint 安装目录中的对应定义。若定义不可用，或计算出的布局会漏掉节点，会改用同类内置算法。自定义约束、图片效果及三维样式可能与原作不同。自定义主题效果、自定义运动路径、互动触发器、媒体播放和按段落的时间线仍有限制。PPT、ODP、DPS 能读写基础页面，尚未映射这里新增的全部字段。请保留原件。详见 [PPTX 模型限制](../vendor/scoop-text/src/scoop.office.pptx/README.md)。

## 多来源编辑

文档宿主管理身份、授权和消息传输。每个编辑器、服务任务或 AI 实例分别连接到一个会话。页和对象使用稳定标识，移动后仍可定位。两端共用 [PPTX 模型](../vendor/scoop-text/src/scoop.office.pptx/src)和[编辑事务](../vendor/scoop-text/src/scoop.office.editing/src/presentation.scoop)，主题和版式来自同一份 [Office 设计规则](../app/shared/slides/design.scoop)。应用层不启动网络服务。端口适合受信任的宿主适配器，外部来源的权限和可见文档范围需要由宿主验证。

### Scoop 与原生应用

无界面环境直接用 [PresentationEdits 和 EditSession](../vendor/scoop-text/src/scoop.office.editing/README.md)。原生应用内在 UI 线程调用 `Suite.connectPresentation(source, access)`，得到绑定到当前文稿的 `DeckPort`。可查询当前版本、上下文、附近事件和回执，提交修改或建议，审核建议并独立撤销或重做。接到修改时，选择跟随页和对象标识，未改变的输入目标可保留编辑状态。关闭演示文稿时已有端口失效。

协作库使用 `PresentationPatch(before, after)` 表达单次事务。每个来源基于同一份已分配标识的快照工作。建议先调用 `context` 读取变化目标，提交后检查 `applied`、`code`、`advice` 和变化前后内容。服务端口接受建议后，调用该端口的 `undo` 可以撤销。用户在画布通过 `DeckSession.decide` 接受的建议进入本地撤销历史。参考[原生端测试](../app/native/tests/slides/show.scoop)及[库级测试](../vendor/scoop-text/src/scoop.office.editing/tests/deck.scoop)。

### 浏览器宿主

以下接口用于发行目录的 `compat.html` 页面。打开演示工作区后，使用页面加载的同一份 `editor.mjs` 模块。嵌入完整 Canvas 编辑器时见 [React 组件](../app/react)。加载模块后，`connectPresentation`、读取、提交、审批和撤销均同步返回。下面的示例在第一页备注末尾追加一行。

```js
const entry = document.querySelector('script[src$="/editor.mjs"]').src;
const { connectPresentation } = await import(entry);
const port = connectPresentation(
  { actor: "assistant", instance: crypto.randomUUID(), origin: "review", kind: "agent" },
  { write: true }
);
const { revision, document: deck } = port.snapshot();
const slide = deck.slides[0];
const edits = [{
  slide: slide.uid, field: "notes", expected: slide.notes,
  value: slide.notes + "\n补充本页数据来源"
}];
const result = port.submit(1, revision, edits);
if (result.applied) {
  console.log(result.changes, port.around(result.revision, 2));
} else {
  console.log(result.code, result.conflictRevision, port.context(edits[0]));
}
port.close();
```

- 每次提交一个非空数组，同一批次中每个字段只能修改一次。可修改全稿的 `theme` 和 `order`、页面的 `notes`、`section`、`sectionName`、`layout`、`layoutName`、`hidden`、`transition`、`animations`、对象顺序等。对象字段需要同时传入 `slide` 和 `shape` 的 `uid`。同一节的各页共用名称和 GUID，重排须保持连续。顺序操作使用现有标识的完整排列。主题、版式的元数据和涉及的对象样式或位置应在一批内一并提交。
- 请求序号从 1 开始，成功后递增。原样重试成功请求可取到相同回执。失败不消耗序号。冲突时按新的快照重新评估意图，避免无条件覆盖。可用 `receipt(n)` 查询近期回执，`undo(n)` 和 `redo(n)` 只操作该来源自己的历史。
- 每次成功提交返回 `revision` 和各目标的 `before`、`after`。目标不存在、条件不符、版本过旧、同字段冲突、只读或保存中会明确返回失败。当前保存 256 个近期事件、每个端口 80 个撤销步骤。通过 `read(base)` 可获取该版本之后的新事件。历史过期时读取新快照。创建和删除也使用同一端口。网页以 `field: "shape"` 或 `field: "slide"` 传完整对象和稳定的 uid，删除传 `value: null`。用 `index` 指定插入位置。涉及动画引用时要同批移除关联效果。如果其他来源后来为对象添加了动画，撤销对象创建也会检查这些引用。网页端口可以创建文本、形状、线条、表格、组合和图表，图片需通过界面导入。全稿的 `templates`、页面的 `layoutId` 和 `notesPage`、对象的 `paragraphs`、`table`、`chart`、`viewport` 和 `children` 也可提交。修改嵌套结构时按快照复制目标字段，使用原值作为 `expected`，保留媒体引用。详见[端口测试](../tests/slides.test.mjs)和[浏览器工作区测试](../app/web/tests/presentation.mjs)。

### 审核 AI 建议

只允许提议的来源使用 `{ suggest: true }` 连接，调用 `suggest(n, base, edits)`。建议序号和写入序号分别计数。返回 `PendingReview` 时文档版本不变。建议包含变化前后的字段和 `proposal.id`，用 `suggestion(n)` 查询请求及其最新决定，`outcome(id)` 按提议标识查询，`reviews(cursor)` 单独读取审核事件。关闭尚未完成的任务会撤销待审建议。

可把额外的读取条件作为第四个参数传给 `suggest` 或 `submit`。每个条件包含与写入相同的目标字段和可选的 `expected`。对备注的建议会自动核对本页文字。只移动对象不会让这条建议失效。原文更新、目标删除或同一字段被改写时，审批可能返回 `PreconditionFailed`、`InvalidRange` 或 `Overlap`，该提案会转入 `Refresh`。需要重新阅读内容后再提出新建议。

从建议的基线算起，经过 256 次成功修改仍可审核。第 257 次修改会让未决建议过期，`suggestion(n)` 返回 `HistoryExpired`。这段历史只属于当前会话。[原生测试](../app/native/tests/slides/transactions.scoop)和[网页测试](../tests/slides.test.mjs)使用[同一份用例数据](../app/native/tests/slides/transactions.json)。

带 `{ review: true, write: true }` 权限的端口通过 `pending()` 查看待审建议，调用 `accept(n, id)` 或 `reject(id)` 作决定。接受时再次检查版本、冲突和前置条件。审批者和建议作者分别记在 `source` 和 `author`，审批者端口的历史与工作区撤销按钮指向同一项。在一处撤销后，另一处可以重做。关闭审批者端口后，工作区仍可撤销已接受的建议。其他来源直接写入的操作不进入用户撤销栈。`advice` 给出下一步，例如等待审核、刷新上下文或请求人工处理。
