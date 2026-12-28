# 编辑和放映演示文稿

在起始页打开「演示」，使用内置示例或打开本地文件。保存为 `.slidelite` 可以保留协作版本、署名和引用。需要与其他演示软件交换文件时，可另存 PPTX。

| 操作 | 用法 |
| --- | --- |
| 组织章节 | 在原生端「幻灯片」或网页端「章节」中，从当前页新建节。可重命名、按整节上移或下移，移除节时保留页。点左侧节标题可以折叠和展开，不影响其他参与者。 |
| 拖动页面 | 将缩略图拖到另一页的前半部或后半部，在该页之前或之后插入。跨节移动时，被拖动的页加入目标页所在节。相邻两页之间的拖放也可能只改变分节。 |
| 拖入内容 | 将文字或支持的图片拖到当前页，编辑器以落点为对象中心，靠近边缘时把对象移回页内。一次撤销即可移除新对象。 |
| 对象多选 | 按住 Shift 依次点选对象，可在选区内对齐、等间距分布或统一尺寸。分布至少需要三个对象，调整后保留动画目标和图层顺序。 |
| 表格 | 选中表格后可以追加行列或删除末行末列。删除会去掉对应内容，可通过撤销恢复。 |
| 设计 | 选择主题一次应用到全稿。给当前页选择标题、标题和内容、两栏内容、仅标题或空白。版式会调整文字占位符并补足缺少的占位对象，保留其他图形。 |
| 切换 | 选择无、淡化、推进、擦除或覆盖，设置方向、时长、单击和定时换页，可将切换应用到全部页面。 |
| 动画 | 先选对象，再添加出现、淡化、飞入、擦除或缩放效果。选中一条效果可设为退出动画，调整顺序、时长、延迟或删除。开始方式有单击时、与上一动画同时、上一动画之后。 |
| 放映 | F5 从头开始，Shift + F5 从当前页开始，也可用功能区按钮。方向键逐步播放或返回，自动跳过隐藏页。B 暂时黑屏，N 显示或隐藏本页备注，Esc 回到编辑或只读视图。备注显示在同一个画面上，投影时观众也能看到。 |

只读模式仍可放映。播放进度和黑屏属于本机视图状态，不会写入文档历史。放映期间收到的新备注不会重新触发已播放的动画。切换和动画的时长按毫秒保存。网页的[放映控制器](../app/web/web/slide-player.mjs)记录当前动画组和暂停时间，使用两端共用的时间线计算各效果的开始时刻。网页端的动画依赖浏览器 Web Animations 支持，系统可能限制进入全屏。

PPTX 读写覆盖上表中的演示效果。复杂多母版、自定义运动路径、互动触发器、媒体播放和以段落为单位的时间线仍可能简化。PPT、ODP、DPS 能读写基础页面，尚未映射这里新增的全部字段。请保留原件。详见 [PPTX 模型限制](../vendor/scoop-text/src/scoop.office.pptx/README.md)。

## 多来源编辑

文档宿主管理身份、授权和消息传输。每个编辑器、服务任务或 AI 实例分别连接到一个会话。页和对象使用稳定标识，移动后仍可定位。两端共用 [PPTX 模型](../vendor/scoop-text/src/scoop.office.pptx/src)和[编辑事务](../vendor/scoop-text/src/scoop.office.editing/src/presentation.scoop)，主题和版式来自同一份 [Office 设计规则](../app/shared/slides/design.scoop)。应用层不启动网络服务。端口适合受信任的宿主适配器，外部来源的权限和可见文档范围需要由宿主验证。

### Scoop 与原生应用

无界面环境直接用 [PresentationEdits 和 EditSession](../vendor/scoop-text/src/scoop.office.editing/README.md)。原生应用内在 UI 线程调用 `Suite.connectPresentation(source, access)`，得到绑定到当前文稿的 `DeckPort`。可查询当前版本、上下文、附近事件和回执，提交修改或建议，审核建议并独立撤销或重做。接到修改时，选择跟随页和对象标识，未改变的输入目标可保留编辑状态。关闭演示文稿时已有端口失效。

协作库使用 `PresentationPatch(before, after)` 表达单次事务。每个来源基于同一份已分配标识的快照工作。建议先调用 `context` 读取变化目标，提交后检查 `applied`、`code`、`advice` 和变化前后内容。服务端口接受建议后，调用该端口的 `undo` 可以撤销。用户在画布通过 `DeckSession.decide` 接受的建议进入本地撤销历史。参考[原生端测试](../app/native/tests/slides/show.scoop)及[库级测试](../vendor/scoop-text/src/scoop.office.editing/tests/deck.scoop)。

### 浏览器宿主

在演示工作区已经打开后，使用页面加载的同一份 `editor.mjs` 模块。加载模块后，`connectPresentation`、读取、提交、审批和撤销均同步返回。下面的示例在第一页备注末尾追加一行。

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
- 每次成功提交返回 `revision` 和各目标的 `before`、`after`。目标不存在、条件不符、版本过旧、同字段冲突、只读或保存中会明确返回失败。当前保存 256 个近期事件、每个端口 80 个撤销步骤。通过 `read(base)` 可获取该版本之后的新事件。历史过期时读取新快照。创建和删除也使用同一端口。网页以 `field: "shape"` 或 `field: "slide"` 传完整对象和稳定的 uid，删除传 `value: null`。用 `index` 指定插入位置。涉及动画引用时要同批移除关联效果。如果其他来源后来为对象添加了动画，撤销对象创建也会检查这些引用。网页端口可以创建文本、形状、线条和表格，图片需通过界面导入。详见[端口测试](../tests/slides.test.mjs)和[浏览器工作区测试](../app/web/tests/presentation.mjs)。

### 审核 AI 建议

只允许提议的来源使用 `{ suggest: true }` 连接，调用 `suggest(n, base, edits)`。建议序号和写入序号分别计数。返回 `PendingReview` 时文档版本不变。建议包含变化前后的字段和 `proposal.id`，用 `suggestion(n)` 查询请求及其最新决定，`outcome(id)` 按提议标识查询，`reviews(cursor)` 单独读取审核事件。关闭尚未完成的任务会撤销待审建议。

可把额外的读取条件作为第四个参数传给 `suggest` 或 `submit`。每个条件包含与写入相同的目标字段和可选的 `expected`。对备注的建议会自动核对本页文字。只移动对象不会让这条建议失效。原文更新、目标删除或同一字段被改写时，审批可能返回 `PreconditionFailed`、`InvalidRange` 或 `Overlap`，该提案会转入 `Refresh`。需要重新阅读内容后再提出新建议。

从建议的基线算起，经过 256 次成功修改仍可审核。第 257 次修改会让未决建议过期，`suggestion(n)` 返回 `HistoryExpired`。这段历史只属于当前会话。[原生测试](../app/native/tests/slides/transactions.scoop)和[网页测试](../tests/slides.test.mjs)使用[同一份用例数据](../app/native/tests/slides/transactions.json)。

带 `{ review: true, write: true }` 权限的端口通过 `pending()` 查看待审建议，调用 `accept(n, id)` 或 `reject(id)` 作决定。接受时再次检查版本、冲突和前置条件。审批者和建议作者分别记在 `source` 和 `author`，审批者端口的历史与工作区撤销按钮指向同一项。在一处撤销后，另一处可以重做。关闭审批者端口后，工作区仍可撤销已接受的建议。其他来源直接写入的操作不进入用户撤销栈。`advice` 给出下一步，例如等待审核、刷新上下文或请求人工处理。
