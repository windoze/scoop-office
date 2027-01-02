# Scoop Office

[![CI](https://github.com/windoze/scoop-office/actions/workflows/ci.yml/badge.svg)](https://github.com/windoze/scoop-office/actions/workflows/ci.yml)

编辑文档、工作簿和演示文稿。桌面版每份文件有独立窗口，可以同时编辑多份同类型文件。桌面应用使用 Scoop UI、原生窗口和 Skia，直接编译为机器码，可离线工作。浏览器把同一个 [Scoop UI 编辑器](app/editor) 编译为 WasmGC，在 Canvas 上绘制。桌面与网页共用功能区、选区、编辑命令、排版和 Office 格式库。其他网页可以使用 [React 组件](app/react) 嵌入编辑器。

[在线使用 Scoop Office](https://registry.scoop-lang.org/artifacts/office-lite/index.html) · [下载桌面版](https://github.com/windoze/scoop-office/releases/latest)

![Scoop Office 起始页](docs/home.png)

## 打开和保存

可以新建空白文件、打开工作区里的示例，也可以把本地文件拖到起始页或已打开的编辑器。桌面版在起始页打开文件时沿用当前窗口，在编辑器中新建或打开其他文件时会另开窗口。再次打开同一路径会切回已有窗口。网页版通过左上角的首页按钮回到起始页，可以继续编辑文字、表格和演示各一份。打开文件的大小上限为 128 MiB。

桌面端新建文件后首次点「保存」，在系统对话框里选择文件格式，文件名的扩展名会随之更新。打开已有文件后，「保存」会按原格式更新原文件。「另存为」默认选中当前格式，成功后会切换到新文件。只读文件须另存，WPS 模板 WPT、ETT、DPT 会分别以 WPS、ET、DPS 副本打开。网页版可在支持文件选择 API 的浏览器中打开和更新本地文件。另存后继续编辑新文件。浏览器不支持写入、权限失效或原文件在外部改过时，可以下载副本。

| 工作区 | 桌面新文件默认格式 | 其他可读写格式 | 常用功能 |
| --- | --- | --- | --- |
| [文字](docs/text.png) | `.wordlite` | DOCX、DOC、ODT、WPS | 分页、查找替换、表格、浮图和嵌入组件、样式与列表、公式、批注、修订与校对、协作与版本历史 |
| [表格](docs/sheet.png) | `.sheetlite` | XLSX、XLS、ODS、ET | 工作表和行列编辑、数字与条件格式、跨表公式、动态数组、透视表、可编辑的 XLSX 图表、协作与版本历史 |
| [演示](docs/slide.png) | `.slidelite` | PPTX、PPT、ODP、DPS | 分节、主题和版式、多对象排列、表格、动画、切换、演讲备注与放映、协作与版本历史 |

桌面和网页可以互开 `.wordlite`、`.sheetlite` 和 `.slidelite`。这些格式保留署名、已提交的版本、引用和待提交修改。表格和演示还会记住选中的单元格或当前幻灯片。保存为 DOCX、XLSX、PPTX 等通用格式时，只写入当前稿。需要保留历史，请在关闭前通过「协作」保存或下载协作稿。

桌面和网页都支持只读。文字工作区优先排版可见页，其余部分由后台任务继续处理。桌面优先使用文档指定的已安装字体。各端缺少 Times New Roman、Arial 或 Calibri 时，文字工作区分别使用 Liberation Serif、Liberation Sans 或 Carlito，保留文档原来的字体名。网页另带 Noto Sans CJK SC 和 DejaVu 系列。不同设备上的中文字体仍可能影响断行和分页。网页还可以导入和下载 Word Lite 源文件、导出单页 PNG。可用 `?app=text`、`?app=sheet`、`?app=slide` 直达网页工作区，附加 `&readonly=1` 进入只读。

**请保留原件。** 保存会按模型重新生成文件，部分复杂样式、域、修订、嵌入对象和厂商扩展可能丢失。只处理可识别的 WPS 兼容格式，不执行宏或 ActiveX。浏览器显示下载请求并不代表文件已写入磁盘。会话保存在内存中，关闭前请保存。

使用 Word、Excel 或 PowerPoint 交换文件前，可先查看[功能对照、已知缺口与实测范围](docs/office-compatibility.md)。

## 窗口和导航

- 桌面版点顶栏的「＋」会在新窗口打开起始页。选「文字」「表格」或「演示」后，就在这个窗口里开始编辑。macOS 可从「文件」菜单直接新建指定类型。
- 在 Mac 上按 ⌘W 关闭当前窗口。关掉最后一个窗口后，点 Dock 上的 Scoop Office 图标或按 ⌘N 可重新打开起始页，也可以从「文件」新建或打开。按 ⌘Q 退出应用，未保存的文件会逐窗提示。
- Mac 的「文件 → 打开最近使用」和 Dock 使用同一份系统记录。选择已打开的文档会切回原窗口。文件菜单里的同名文档带文件夹路径。「清除菜单」清除本应用的记录，文档本身不受影响。
- Windows 右键单击任务栏上的 Scoop Office 图标，在跳转列表里选择最近的文档。显示的条数和记录开关由 Windows 控制。
- 收起文字文档的左栏后，把鼠标移到文档区左上角，点击出现的按钮即可恢复目录或缩略图。也可以按 ⌘⇧L 或 Ctrl+Shift+L，或点状态栏的「导航窗格」。
- 在「开始」「段落」或正文右键菜单中打开[段落设置](docs/office-implementation.md#段落设置)，可调整首行缩进、行距、分页、中文版式和制表位。输入「2 字符」会随字号调整，输入「24 磅」则使用固定长度。
- 双击文字文档的上、下页边距，或从功能区选择「页眉」「页脚」，即可在纸面编辑。按回车或点回正文确认，按 Esc 取消。修改会同步到使用同一默认页眉或页脚的各页。当前可编辑默认首行，单独设置的首页、偶数页和分节内容会保留。
- 在文字、表格或演示中右击选区或对象，查看这个位置能用的命令及快捷键。Mac 也可按住 Control 点按。桌面版使用系统菜单，网页版支持方向键选择、Enter 执行和 Esc 关闭。
- 内容超出视区时，可拖动滚动条快速定位。触控板的边界回弹跟随系统及浏览器支持情况。

## 协作与版本历史

在文字工作区打开[《风起五丈原》协作稿](docs/examples/风起五丈原.wordlite)，点「协作」即可查看自己和 AI 助手各自的修改、预览引用、恢复旧版。新文档默认以「我」署名，助手开始读写时会在页边显示自己的光标。你可以标记自己负责的段落，让助手继续写其他部分。

表格和演示也可通过「协作」修改署名、填写提交说明、引用已提交版本、按来源提交或提交整稿。点版本记录可在独立的只读视图里浏览工作表或幻灯片。「恢复到工作稿」会产生一次新的编辑，可以撤销。重新打开协作稿可继续提交上次留下的修改。撤销和重做只对当前编辑会话有效。三类文档各有独立的 AI 会话，共享同一份模型设置。详见[协作指南和样稿](docs/collaboration.md)。

## 拖放编辑

桌面和网页支持拖入文本、PNG、JPEG 和 WebP。WebP 会转为 PNG 后嵌入文档。拖入一个文档文件会打开对应工作区。只读和放映时不会把内容写进当前稿。

- 文字可拖动已选中的内容，保留样式。拖动时按住 macOS 的 Option 或其他平台的 Ctrl 可复制。
- 表格可拖动选区边缘、图片或图表，同样可以按键复制。用制表符和换行分隔的文字会填入多格。涉及合并单元格或动态数组的选区移动和复制会被拒绝。
- 演示可拖动缩略图调整顺序。跨节拖动时，移入的页面加入目标节。拖入文字或图片会在落点插入对象。

## 和 AI 一起写稿

桌面和网页版的三个编辑器都提供「AI 助手」。可以让它查阅当前文件的历史版本、整理文字样式、核对各工作表之间的公式、调整演示稿版式或编写备注。打开[《风起五丈原》设问稿](docs/examples/风起五丈原-设问.wordlite)，选中第二段，发「对，写个大纲」。模型可以调用工具读题、了解分工，把大纲写在设问之后。点击回执的「查看版本」就能核对署名和正文。助手不能自行打开、保存或导出文件。

编辑器会用不同颜色显示协作者的光标和近期修改。上文发生变化时，编辑器尽量保持你正在阅读的行的位置。

桌面和网页均支持 Chat Completions、Responses 和 Anthropic Messages，每种协议都可选 Bearer 或 x-api-key。点「设置」可配置模型和测试连接。没有已保存的配置时各项留空。保存后，桌面版的所有文档共用本机配置，网页 Canvas 的配置仅保留在当前实例中。桌面密钥以明文保存在本地，可随时清除密钥或全部设置。模型不允许跨域访问时，使用[本机同源代理](docs/assistant.md#在本机运行网页版)。

「我来写」标明你负责当前段落，选中相应段落后可以交回。人与 AI 使用同一套分工标记。标记没有锁定作用，助手依靠提示词和协作动态判断如何避让。需要讨论时可以直接说「先聊思路，别改稿」。详见[共同写作和模型配置](docs/assistant.md)。

## 导出 PDF 和打印

桌面与网页的打印菜单均可导出 PDF 或打印。按 Ctrl+P 或 ⌘P 打印，桌面端加 Shift 可直接导出 PDF。PDF 使用当前文档内容，原文件名、保存点和撤销记录不变。网页端先生成 PDF，再从预览打印。浏览器无法直接打印时可以打开或下载 PDF。

文字输出完整分页并排除选区、光标和临时检查标记。演示按原始尺寸每张一页，跳过隐藏页，使用静态画面。字体和文件导入差异可能影响排版。

工作簿按可见且有内容的区域自动分页，选择横向或纵向 A4。编辑器使用当前工作簿的计算结果。命令行 `--convert` 直接读取源文件中缓存的公式结果。若缓存已过期，请先在编辑器中重新计算并保存工作簿。

## 使用功能区

在支持自定义标题栏的 macOS、Windows 和 Linux 窗口中，起始页入口、文档名、保存和阅读模式与窗口按钮共用一行。拖动文档名或空白处移动窗口，双击切换最大化。Windows 和 Linux 由应用绘制最小化、最大化或还原、关闭按钮。Linux 保留 GTK 的边缘缩放、阴影与圆角裁剪。在未启用合成器的 X11 会话中，窗口可能显示直角。

- **文字**　左侧可在「目录」和页面缩略图之间切换。应用标题样式后，目录按层级列出标题，点选即可定位，拖动标题可以重排章节及其子章节。插入到正文里的目录由「插入」单独管理。选中文字后打开[字体菜单](docs/font-menu.png)更改字体。光标处没有选区时，选择会应用到后续输入。状态栏显示选区字符数，点「整页」查看完整页面。工具栏也提供剪切、复制、粘贴、格式刷、段落对齐、行距、列表和清除格式。查找支持区分英文大小写、全词匹配和单处替换。保存为 DOCX 可以保留书签、批注及文字插入和删除修订，重新打开后仍可接受或拒绝。
- **表格**　在名称框输入 `E3:E8`，切换到「数字」设置货币或小数位，在「插入」选择图表类型，选中图表后到「图表设计」调整标题和图例。编辑公式时可拖选引用区域。选区状态栏显示平均值、计数和求和。详见[工作簿操作和兼容范围](docs/spreadsheets.md)。
- **演示**　选择带文字的对象后，在「开始」中设置文字格式，作用于整个对象。按住 Shift 点选多个对象，用「排列」对齐、等距分布、调整尺寸或翻转。可对表格增加或删除行列。「幻灯片」支持移动、复制、隐藏和分节。「设计」「切换」「动画」「放映」提供相应命令。详见[演示操作和多来源编辑接口](docs/presentations.md)。

原生应用在启动时注册一组可用的常用字体。打开字体菜单可按英文名称筛选，用方向键选择、回车确认、Esc 取消。字号菜单也可直接输入 1 到 400 之间的整数磅值。窗口变窄时从「更多」进入剩余命令。浏览器使用打包字体和可加载的内嵌字体，换行可能与桌面略有不同。

[多来源编辑、审批与验收](docs/editor-transactions.md)说明三个工作区的授权范围、回执、候选预览和撤销行为。

[Office 与 WPS 的 JavaScript 宏调研](docs/js-macros.md)介绍原生 `scoop.v8` 与浏览器 Worker 两种执行环境、权限控制和协作事务。当前版本未启用宏执行。

## 构建原生应用

使用 Scoop 0.2.0-alpha.2、Python 3.11 以上版本、Git 和对应平台的编译环境。Windows 使用 MSVC 开发者终端和 `sco`。Linux 桌面链接依赖和安装包工具见 [CI](.github/workflows/ci.yml)。SDK 缺少 Skia 头文件时，脚本优先读取已解析版本的包缓存，也可以用 `--ui ../scoop-ui` 指定头文件辅助脚本。

```sh
git submodule update --init
python3 scripts/native.py --test
python3 scripts/native.py --build
python3 scripts/native.py --sample text
python3 scripts/native.py --read-only --open report.docx
python3 scripts/native.py --convert input.xlsx output.ods
python3 scripts/native.py --convert input.docx output.pdf
scoop install scoop:scoop-bundle:0.2.0
python3 scripts/native.py --bundle
```

桌面版、网页版和命令行使用 [scoop.office.format](vendor/scoop-text/src/scoop.office.format/README.md) 根据内容选择解析器。无法确定格式时会报错。扩展名不匹配，或旧版 DOC 中存在无法完整读写的图形时，编辑器会打开副本，避免直接覆盖原文件。

Word 97–2003 DOC 可以显示并另存正文中的浮动图片、文本框、直线和简单组合图，以及分节页脚里的页码框和装饰图片。保存为 DOC 时按编辑后的锚点重建 OfficeArt 索引。另存为 DOCX 时使用原始图片和 VML 图形。复杂绘图、分节和字体的兼容范围见 [DOC 读写说明](vendor/scoop-text/src/scoop.office.doc/README.md)。

桌面版和网页版通过 `scoop.graphics.tiff` 和 `scoop.graphics.emf` 解码 TIFF、EMF 和 WMF。构建时从包仓库取得解码器，文档中保留原始图片数据。

桌面版使用 `scoop.window` 0.2.1 或以上版本，另存为时可切换格式并自动更新扩展名。开发窗口库时可用 `python3 scripts/native.py --local-window --bundle` 直接编译相邻的 `../scoop-ui`。库在其他位置时加 `--ui 路径`。

`--sample` 和 `--new` 接受 text、sheet、slides。`--convert` 支持同类 Office 格式互转和三种工作区导出 PDF，输出文件必须不存在。也可以从 `build/native-<target>` 直接启动程序。`--smoke` 会打开三个编辑器和只读视图，并测试第二个窗口的创建与关闭。

macOS 的「文件」菜单提供新建、打开、保存、另存为、导出 PDF 和打印。「编辑」菜单随当前选区与撤销记录更新。「显示」可切换只读、AI 助手和版本历史，「窗口」列出已打开的文档，「帮助」可查看快捷键。⌘N 在新窗口打开起始页，⌘1、⌘2、⌘3 分别新建文字、表格、演示，⌘W 关闭当前窗口，⌘Q 退出应用。打开、保存和另存为分别使用 ⌘O、⌘S、⇧⌘S。Windows 和 Linux 使用 Ctrl 组合键。

[Bundle 配置](packaging/Bundle.toml) 供 [本机打包脚本](scripts/package.py) 使用。脚本在当前平台检查转换和实际启动，向 artifacts 输出 Apple Silicon 应用压缩包、Windows x64 NSIS 安装程序或 Linux x64 deb 与 AppImage。macOS 本地包只做临时签名。公开分发使用 [Release 签名与公证流程](docs/release.md)。

### 鸿蒙桌面

面向 HarmonyOS 桌面设备（`2in1`，ARM64），本机使用 HarmonyOS 26 SDK 和 Desktop_2in1 模拟器。系统窗口中的 XComponent 运行与其他桌面端共用的原生 Scoop 编辑器。文件选择、打印、标题栏和演示窗口由 ArkUI 宿主接入。自由窗口模式下，Office 把首页和编辑器工具放进标题栏，保留系统三键、拖动、双击最大化和边框缩放。

```sh
scoopup target add aarch64-unknown-linux-ohos --skip-docs
scoop install scoop:scoop-hmos:0.2.0
export SCOOP_HMOS_HOME="$HOME/repos/command-line-tools"
python3 scripts/harmony.py --check
python3 scripts/harmony.py
```

构建脚本通过 `scoop-hmos` 的 `desktop` 模板生成原生宿主，把工程放在 `build/hmos-office`，在 `dist/harmonyos` 生成未签名的 HAP。模拟器启动后可用下面的命令查看设备并指定安装目标。请按实际设备 ID 调整最后一行。真机或上架需要使用自己的签名和发布配置。

```sh
"$SCOOP_HMOS_HOME/bin/Emulator" -start Desktop_2in1
"$SCOOP_HMOS_HOME/sdk/default/openharmony/toolchains/hdc" list targets
python3 scripts/harmony.py --device 127.0.0.1:5555
```

设备验收时可从首页打开中文示例，再测试拖动、缩放和切换三个编辑器。在空白文档中用拼音输入中文和数字，按 Ctrl+S 选定文件，再用 Ctrl+O 打开核对。检查标题栏的“打印”菜单可导出 PDF、演示放映可按 Esc 返回、关闭未保存的文档可取消。应用只请求网络和打印权限。保存选择器只授权单个文件时，写入失败会尝试还原旧内容，意外断电时无法保证原子替换。


## Web 构建和验证

使用 Node.js、Chrome、Scoop 0.2.0-alpha.2 与 Emscripten 7.0.5。Scoop 需要同时安装本机和 `wasm32-unknown-wasmgc` 两个目标。构建时，`scoop.llm.client` 的编解码代码生成器在本机运行。

```sh
npm ci --ignore-scripts
python3 app/web/build.py build/web
npm test
npm run check -- --all-pages
npm run browser
python3 -m http.server --directory build/web
```

格式和排版回归包括 10 份 DOCX、12 种格式往返，以及后台分页暂停时的编辑与远跳。浏览器验证组合输入、连续输入、撤销重做、保存点和多个工作区之间的状态隔离。

## 嵌入编辑器

原生宿主可通过 [createOfficeEditor](app/editor/component.scoop) 创建会话。浏览器可以直接用 [mountOffice](app/web/web/office-editor.mjs)，也可以使用 [React 组件与示例](app/react/README.md)。[宿主接入说明](app/editor/README.md) 描述资源所有权和保存行为。

构建 Web 后运行 `python3 scripts/package-editor.py`，可在 `dist/editor` 获得 React 本地安装包和可自托管的运行时。嵌入其他页面只需这两份文件。

## 界面资源

桌面和网页使用同一组 [Lucide 图标](packaging/Lucide-LICENSE.txt)。源代码已包含生成后的路径，常规构建无需额外下载图标。需要更换图标时见 [生成脚本](scripts/lucide.cjs)。文字工作区共用的[西文字体和许可](vendor/scoop-text/src/scoop.document.editor/src/fonts)随应用分发。网页内置的 DejaVu 字体与[许可](app/web/fonts/LICENSE)一起存放。

## 代码分层

分层依据、工作稿兼容范围和回归入口见[编辑器职责与验收](docs/editor-boundaries.md)。

- [文字编辑器](vendor/scoop-text/src/scoop.document.editor) 提供文档、编辑事务、阅读锚点和编辑通知。Office 和 Word Lite 示例分别依赖这个库。
- [工作簿与演示编辑](vendor/scoop-text/src/scoop.office.editing) 处理共用事务、建议和冲突。两端都在共享工作区直接调用这些规则。
- [Office 共用代码](app/shared) 放置默认模板、表格绘制、图表、主题和分页打印。
- [协作编辑](app/collaboration/src) 提供本地用户与 AI 的署名、分工、提交、引用和版本恢复。桌面与网页共用[模型工具和提示词](app/collaboration/src/partner-tools.scoop)，对话不进入文档历史。
- [模型客户端](app/assistant/client.scoop) 在桌面和网页复用协议、工具历史和流式请求。Canvas 客户端通过浏览器事件循环驱动请求。
- [共享编辑器](app/editor) 包含文字、表格、演示和应用界面。[原生宿主](app/native/src) 负责窗口调度、系统文件对话框和异步读写。关闭前逐文档核对保存点。
- [工作稿与版本](app/workspace) 统一表格和演示的工作稿封装、版本说明、引用与恢复。桌面和网页共用同一套读写逻辑。
- [网页宿主](app/web/canvas) 挂载同一个编辑器。网页适配层管理浏览器文件、打印预览、全屏和组件生命周期。原有网页接口通过发行目录中的 `compat.html` 保留。
- [素材声明](NOTICE.md) 和 [发布工作流](.github/workflows/release.yml)。

许可为 MIT 或 Apache-2.0。
