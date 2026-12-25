# Office 与 WPS 的 JavaScript 宏

**调研提案。** 建议桌面端使用独立的 `scoop.v8` 执行进程，WASM 端由浏览器自带的 JavaScript 引擎在专用 Worker 中运行。两端共享 JavaScript 对象模型、读写权限和编辑事务协议。第一阶段只开放用户主动运行的受信脚本。

[既有试验](../vendor/scoop-text/examples/office-lite/MACROS.md)在 Apple Silicon 上用固定 ES 模块调用只读宿主函数，得到 `12 × 1680 = 20160`。本次调研核对了源码和官方资料，未执行外部宏，也未运行下述原型。跨平台隔离、文件回存和兼容性矩阵均待实现与验证。

## 兼容范围

| 来源 | 调用约定 | 优先级和边界 |
| --- | --- | --- |
| [WPS JS 宏](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/macro-editor-api/javascript-runtime-instructions) | 基于 V8，可同步访问 [Application.ActiveSheet](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/et/Application/member/ActiveSheet) | 优先支持工作表、区域、值、公式、格式、图表。控件、事件与加载项另行适配。 |
| [Office Scripts](https://learn.microsoft.com/en-us/office/dev/scripts/develop/scripting-fundamentals) | Excel 的 TypeScript 脚本以 `main(workbook: ExcelScript.Workbook)` 为入口 | 先支持常用 ExcelScript API。脚本通常存为 [OneDrive 中的 .osts 文件](https://learn.microsoft.com/en-us/office/dev/scripts/overview/script-storage)，不能假设工作簿内带有源码。 |
| [Office.js 加载项](https://learn.microsoft.com/en-us/office/dev/add-ins/develop/application-specific-api-model) | `Excel.run`、`Word.run`、`PowerPoint.run` 创建代理对象，通过 `load` 和 `context.sync()` 批量交互 | 后续支持数据操作子集。任务窗格、加载项清单、登录及分发超出首期范围。 |
| [WPS AirScript](https://open.wps.cn/documents/app-integration-dev/guide/dbsheet/AirScript/AirScript-instro) | 在线脚本平台 | 云端数据和调度接口单独适配。 |
| [VBA](https://learn.microsoft.com/en-us/office/dev/scripts/resources/vba-differences) | 独立语言、对象模型和事件机制 | V8 无法直接执行。先识别并提示保存风险，保留原件。 |

先在构建时用固定版本的 [TypeScript 编译器](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API)预编译受信示例。导入外部 TypeScript 前增加类型检查、[Office Scripts 限制](https://learn.microsoft.com/en-us/office/dev/scripts/develop/typescript-restrictions)检查和源码位置映射。单文件转译只解决语法转换。

## 模块边界

- 建议新增 `scoop.office.automation`，定义授权范围、快照、类型化命令、限额与执行结果。格式库保持纯读写，打开、预览、只读、打印和转换均不自动执行脚本。
- [编辑库](../vendor/scoop-text/src/scoop.office.editing/README.md)负责领域校验、并发合并与逆操作。工作簿宏走与 UI 相同的表格事务，演示复用 [PresentationEdits](presentations.md)，文字使用稳定的段落和对象地址。宏命令不得把公式、图表或嵌入对象降级为文字。
- 应用管理脚本清单、运行与停止、权限确认、变更预览、审批和诊断。脚本仅接收获准访问的数据片段，不能直接持有文档会话、DOM、文件路径、原生对象或凭据。
- 两端共用一份 JS SDK 和类型声明，各自实现传输与执行器。桌面辅助程序单独依赖 `scoop.v8`，浏览器构建不链接 V8。

## 从授权到提交

以下接口属于设计建议。文档宿主管理身份和提交顺序，执行器只能返回候选操作。

| 接口 | 行为 |
| --- | --- |
| `prepare(request)` | 绑定文档生命周期、来源、脚本版本、允许的读取和写入范围、允许的操作及资源限额。 |
| `snapshot(grant)` | 固定基线版本和目标标识，按区域只提供被授权的单元格、格式、依赖和对象。 |
| `run(runId, script, snapshot, limits)` | 在独立环境中计算，返回命令列表、返回值、日志和源码诊断。 |
| `preview(plan)` | 在临时模型上校验，显示每个目标修改前后的内容、受影响公式和图表。 |
| `commit(plan, sequence)` | 宿主重验授权、文档状态和版本，整批提交或生成待审建议。 |
| `cancel(runId)`、`receipt(runId)` | 取消未提交任务，查询执行和编辑结果。已提交时返回真实回执，由用户决定是否撤销。 |

首版协议采用带版本号的 UTF-8 JSON。64 位标识和版本号编码为十进制字符串。大块数据用带长度限制的字节数组，浏览器可[转移 ArrayBuffer](https://html.spec.whatwg.org/multipage/structured-data.html#safe-passing-of-structured-data)。拒绝未知命令、越界坐标、非有限数值和形状不匹配的矩阵。V8 私有序列化数据只用于同一引擎内部。

首批命令建议包括 `setValues`、`setFormula`、`setNumberFormat` 和 `addChart`。区域用工作表标识、起始行列和行列数表示。每个命令附带基线快照中的目标标识，宿主从自己的快照校验原值。大区域按块传输，限制运行时间、总单元格数、依赖数量、消息和日志的累计字节数。分块属于传输实现，全部验证通过后才对文档可见。

WPS 和 ExcelScript 适配器从本地快照同步读值，写入先更新暂存副本，后续读取能看到自己的改动。遇到授权范围外的动态访问时明确失败，交给用户调整范围后重试。Office.js 适配器可在 `context.sync()` 时批量取数、验证和更新代理。首版计划只在整次宏成功后发布修改，需向依赖中途可见结果的调用方说明这一差异。

## 表格对象模型

下列映射面向正在开发的[工作簿模型](../vendor/scoop-text/src/scoop.office.xlsx/src/model.scoop)与公式 API，具体签名以该分支落地版本为准。

| 领域 | WPS | ExcelScript |
| --- | --- | --- |
| 工作表 | `Application.ActiveSheet`、`Worksheets.Item()` | `getActiveWorksheet()`、`getWorksheet()` |
| 区域 | `Range()`、`Cells.Item()` | `getRange()`、`getRangeByIndexes()` |
| 值与公式 | `Value2`、`Formula` | `getValues()`、`setValues()`、`getFormulas()`、`setFormulas()` |
| 格式 | `Font`、`Interior`、`NumberFormat` | `getFormat()`、`setNumberFormat()` |
| 图表 | `ChartObjects` 常用操作 | `addChart()`、系列和标题 |

同一文档会话内按 `XlsxSheet.id` 定位。宿主在首次分发快照前补齐零值和重复标识，内部统一使用零基坐标。工作表重排后重新解析目标，行列经过插入、删除或移动且无法安全重定位时报告冲突。图表命令映射到 `XlsxDrawing.chart`、`XlsxChart` 和 `XlsxSeries`，保留数据源引用、标签、锚点及空值间隙。宿主检查公式和系列引用的每个工作表与区域，阻止通过间接引用读取授权外的数据。

- 区分空格、空字符串、空单元格、错误、布尔、数值、公式和缓存结果。WPS [Value2](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/et/Range/member/Value2) 以数值表示日期时需尊重工作簿的 `date1904` 设置。
- [WPS Formula](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/et/Range/member/Formula) 对外带等号，`XlsxCell.formula` 内部去掉首个等号。通用接口区分文字和公式写入。[ExcelScript.Range.setValues](https://learn.microsoft.com/en-us/javascript/api/office-scripts/excelscript/excelscript.range?view=office-scripts) 对以 `+`、`-`、`=` 开头的字符串有专门规则，适配层需分别验证。
- 由宿主调用工作簿公式 API 重算，公式引用平移和实际求值分别校验。需要同步读取重算结果而执行器缺少该能力时，返回明确的能力错误，避免误用旧缓存。自定义函数以后按纯函数接口独立设计，禁用文档写入、网络访问和递归宏触发。

## 协作、撤销和回执

复用[多来源编辑协议](../vendor/scoop-text/docs/09-collaboration.md)。本机、网页、后台任务及 AI 的身份由宿主绑定到 `EditSource`，权限通过 `EditAccess` 指定。每次运行可销毁执行器，负责撤销的 `EditPort` 由文档宿主长期持有。`runId` 与来源实例分开管理，因为[端口关闭](../vendor/scoop-text/src/scoop.document.editing/src/sources.scoop)会清空该来源的撤销与重做记录。

1. 在文档拥有者的串行提交点检查基线、读写依赖、预期值、只读状态及授权。首版可保守核对全部授权输入快照。例如脚本读取 B2 后计算 D2，另一人修改了 B2，即使 D2 未变也应拒绝旧结果。无关区域的修改可以独立合并。
2. 一个宏计划对应一次原子事务和一次撤销。撤销时仅应用该来源的逆操作。已接受的操作同步给其他客户端，避免各端重跑脚本。保存点对应实际序列化的版本。
3. 仅有建议权限时调用 `suggest`。批准前再次检查冲突，保留审批者和提议作者。待审状态不得报告为已写入。
4. 回执保留 `applied`、`code`、`advice`、`revision`、`conflictRevision`、`before` 和 `after`。按授权范围提供 `context`、`around` 和各目标摘要。执行层另附运行编号、阶段、耗时和脚本行列号。磁盘保存、远端同步与模型提交分别确认。
5. 响应丢失时按原端口、序号、基线和载荷查询或重试。历史过期时先核对当前状态。取消时先使运行授权失效，再停止执行器并忽略迟到消息，避免重复提交。

## 运行隔离与部署

### 桌面端

[scoop.v8 0.1.3](https://github.com/scoop-lang/scoop-v8/blob/ce5ef6a/Cone.toml) 列出 macOS ARM64、Linux glibc x64 和 ARM64、Windows MSVC UCRT x64。Windows MinGW 与 WasmGC 未列入目标。当前构建关闭了 V8 Sandbox，建议把所有脚本与文档主进程隔离，默认关闭文件、网络、系统命令、剪贴板和任意模块加载。独立进程还需要操作系统级权限限制。[绑定设计](https://github.com/scoop-lang/scoop-v8/blob/ce5ef6a/docs/design.md) · [V8 官方隔离建议](https://v8.dev/docs/untrusted-code-mitigations)

每次运行新建 `JsRuntime`，在创建线程调用和关闭。用 `defineModule` 注册受信 SDK。创建线程取得 `interruptKey()` 后交给独立计时线程，超时时调用 `interruptJs(key)`。取消 Promise 等待只会停止等待，宿主还要处理挂起回调和无响应进程。进程级内存配额与强制终止由外部管理器负责。

- macOS 评估 [XPC 服务](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/CreatingXPCServices.html)及 App Sandbox。按实际构建核验辅助程序的 [JIT 权限](https://developer.apple.com/documentation/BundleResources/Entitlements/com.apple.security.cs.allow-jit)，将必要的例外限于辅助程序。[签名脚本](../scripts/notarize.sh)需要先签辅助程序再签主应用。[Apple 签名指南](https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac/)
- Windows 评估 [AppContainer](https://learn.microsoft.com/en-us/windows/win32/secauthz/appcontainer-isolation) 和 [Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)，分别约束访问权限和资源使用。
- Linux 评估 [Landlock](https://docs.kernel.org/userspace-api/landlock.html)、命名空间、[seccomp](https://docs.kernel.org/userspace-api/seccomp_filter.html) 和 [cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)。系统能力不足时保持外部脚本执行关闭。

### WASM 端

建议每次宏运行新建专用 Worker，避免占用[现有编辑和排版 Worker](../app/web/web/worker.mjs)。首期仅按脚本标识加载随包发布的固定模块。新增静态文件时同步更新[应用资源清单](../app/web/release_tree.py)与[线上验证清单](../vendor/scoop-text/examples/web-word-lite/release_tree.py)。

Worker 仍可访问部分网络和存储接口。外部脚本应在独立、无登录凭据的来源上评估。由该来源的宿主页创建 Worker，校验消息来源和发送窗口后交接专用 `MessagePort`。给 Worker 脚本响应单独设置 CSP，限制网络、脚本来源与子 Worker。主编辑器不开放动态代码执行权限。超时由外部宿主调用 `Worker.terminate()`。浏览器无法满足隔离或内存限制的场景只开放受信模块。[Worker 规范](https://html.spec.whatwg.org/multipage/workers.html) · [消息通道](https://html.spec.whatwg.org/multipage/web-messaging.html) · [CSP 规范](https://www.w3.org/TR/CSP3/) · [Worker 的 CSP](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers#content_security_policy)

## 最小原型与分阶段验收

用自建工作簿在 B2、C2 分别填入 12 和 1680。下列两段是拟验证的不同入口，每次只运行其中一个。

```js
function Amount() {
  const cell = Application.ActiveSheet.Range("D2");
  cell.Formula = "=B2*C2";
  cell.NumberFormat = "#,##0.00";
}
```

```ts
function main(workbook: ExcelScript.Workbook) {
  const cell = workbook.getActiveWorksheet().getRange("D2");
  cell.setFormula("=B2*C2");
  cell.setNumberFormat("#,##0.00");
}
```

| 阶段 | 交付与验收 |
| --- | --- |
| P0 协议 | 用固定命令验证原子提交。D2 数值为 20160，格式保留。一次撤销和重做覆盖公式与格式，回到保存点后文档状态正确。 |
| P1 执行器 | 原生辅助进程和浏览器 Worker 运行受信示例，比较命令、结果、诊断。测试异常、超时、取消、只读、撤销授权和关闭文档。连续输入和滚动保持响应。 |
| P2 表格兼容 | 在 Excel 和 WPS 对照值、格式、日期、公式与图表。保存再导入后数据源和系列仍可编辑。记录大范围读写时间、主线程占用及峰值内存。 |
| P3 多来源和三类文档 | 验证 AI 建议、重复投递、并发修改依赖、无关区域合并、按来源撤销。扩展文字、演示对象模型和 Office.js 的数据操作子集。 |
| P4 脚本文件 | 用自建样本验证[WPS 项目导入导出](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/wps-integration-mode/wps-macro-editor-development/ui-composition/menubar)、来源授权和文件回存，再评估录制、纯函数与事件。 |

[文件识别](../vendor/scoop-text/src/scoop.office/src/exchange.scoop)能发现部分宏标记，未检出标记无法证明文件不含脚本。本次资料不足以确认 WPS JS 宏在各容器中的完整存储规范。保存前应明确区分保留宏副本、移除宏副本和无法保真回存，最后一种情况应保留原件。
