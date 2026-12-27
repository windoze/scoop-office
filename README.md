# Scoop Office

[![CI](https://github.com/windoze/scoop-office/actions/workflows/ci.yml/badge.svg)](https://github.com/windoze/scoop-office/actions/workflows/ci.yml)

在一个窗口里编辑文档、工作簿和演示文稿。桌面应用使用 Scoop UI、原生窗口和 Skia，直接编译为机器码，可离线工作。浏览器使用独立的 WasmGC 构建。两者共享文字编辑模型、排版引擎和 Office 格式库。

[在线使用 Scoop Office](https://registry.scoop-lang.org/artifacts/office-lite/index.html) · [下载桌面版](https://github.com/windoze/scoop-office/releases/latest)

![Scoop Office 起始页](docs/home.png)

## 打开和保存

可以新建空白文件、打开工作区里的示例，网页端还支持把本地文件拖到起始页。文字、表格、演示各保留一个会话。从左上角返回起始页可以查看各自的未保存状态。桌面端用系统对话框另存为，网页端下载副本。打开文件的大小上限为 128 MiB。WPS 模板 WPT、ETT、DPT 会分别作为 WPS、ET、DPS 副本打开，保存时保留原模板。

| 工作区 | 可打开和生成 | 常用功能 |
| --- | --- | --- |
| [文字](docs/text.png) | DOCX、DOC、ODT、WPS、Word Lite | 分页、查找替换、表格、浮图和嵌入组件、样式与列表、公式、批注、修订与校对、协作与版本历史 |
| [表格](docs/sheet.png) | XLSX、XLS、ODS、ET | 工作表和行列编辑、数字与条件格式、跨表公式、动态数组、透视表、可编辑的 XLSX 图表 |
| [演示](docs/slide.png) | PPTX、PPT、ODP、DPS | 分节、主题和版式、多对象排列、表格、动画、切换、演讲备注与放映 |

桌面和网页都支持只读。文字工作区优先排版可见页，其余部分由后台任务继续处理。桌面使用系统字体，网页文字工作区内置 Noto Sans CJK SC、DejaVu Sans、DejaVu Serif 和 DejaVu Sans Mono。字体不同会影响换行和分页。网页还可以导入和下载 Word Lite 源文件、导出单页 PNG。可用 `?app=text`、`?app=sheet`、`?app=slide` 直达网页工作区，附加 `&readonly=1` 进入只读。

**请保留原件。** 保存会按模型重新生成文件，部分复杂样式、域、修订、嵌入对象和厂商扩展可能丢失。只处理可识别的 WPS 兼容格式，不执行宏或 ActiveX。浏览器显示下载请求并不代表文件已写入磁盘。会话保存在内存中，关闭前请保存。

## 协作与版本历史

在文字工作区打开[《风起五丈原》协作稿](docs/examples/风起五丈原.wordlite)，点「协作」即可查看自己和 AI 助手各自的修改、预览引用、恢复旧版。新文档默认以「我」署名，助手开始读写时会在页边显示自己的光标。你可以标记自己负责的段落，让助手继续写其他部分。

在协作面板保存或下载 `.wordlite` 可保留署名、版本和待提交修改。只需分享正文可导出 DOCX 或 PDF。目前支持本地用户与 AI 协作。详见[协作指南和样稿](docs/collaboration.md)。

## 和 AI 一起写稿

桌面和网页版的文字工作区都可以直接打开「AI 助手」。打开[《风起五丈原》设问稿](docs/examples/风起五丈原-设问.wordlite)，选中第二段，发「对，写个大纲」。模型可以调用工具读题、了解分工，把大纲写在设问之后。点击回执的「查看版本」就能核对署名和正文。

编辑器会用不同颜色显示协作者的光标和近期修改。上文发生变化时，编辑器尽量保持你正在阅读的行的位置。

桌面和网页都可以选 Chat Completions、Responses 或 Anthropic Messages。点「设置」在侧栏配置模型。网页首次打开留空，应用后会在当前浏览器中明文保存设置和密钥，再次打开同一网页即可复用。可随时清除密钥或全部设置。模型不允许跨域访问时，使用[本机同源代理](docs/assistant.md#在本机运行网页版)。

「我来写」标明你负责当前段落，选中相应段落后可以交回。人与 AI 使用同一套分工标记。标记没有锁定作用，助手依靠提示词和协作动态判断如何避让。需要讨论时可以直接说「先聊思路，别改稿」。详见[共同写作和模型配置](docs/assistant.md)。

## 导出 PDF 和打印

桌面端的打印菜单和网页端的文件菜单均可导出 PDF 或打印。按 Ctrl+P 或 ⌘P 打印，桌面端加 Shift 可直接导出 PDF。PDF 使用当前文档内容，原文件名、保存点和撤销记录不变。网页端先生成 PDF，再从预览打印。浏览器无法直接打印时可以打开或下载 PDF。

文字输出完整分页并排除选区、光标和临时检查标记。演示按原始尺寸每张一页，跳过隐藏页，使用静态画面。字体和文件导入差异可能影响排版。

工作簿按可见且有内容的区域自动分页，选择横向或纵向 A4。桌面编辑器使用当前工作簿的计算结果，网页端在输出前重算支持的公式。命令行 `--convert` 直接读取源文件中缓存的公式结果。若缓存已过期，请先在编辑器中重新计算并保存工作簿。

## 使用功能区

在支持扩展标题栏的 macOS 和 Windows 窗口中，工作区切换、文档名、保存和阅读模式与系统窗口按钮共用一行。拖动文档名或空白处移动窗口，双击切换最大化。Linux 保留 GTK 系统标题栏。

- **文字**　选中文字后打开[字体菜单](docs/font-menu.png)更改字体。光标处没有选区时，选择会应用到后续输入。状态栏显示选区字符数，点「整页」查看完整页面。工具栏也提供剪切、复制、粘贴、格式刷、段落对齐、行距、列表和清除格式。查找支持区分英文大小写、全词匹配和单处替换。保存为 DOCX 可以保留书签、批注及文字插入和删除修订，重新打开后仍可接受或拒绝。
- **表格**　在名称框输入 `E3:E8`，切换到「数字」设置货币或小数位，在「图表」插入图表。编辑公式时可拖选引用区域。选区状态栏显示平均值、计数和求和。详见[工作簿操作和兼容范围](docs/spreadsheets.md)。
- **演示**　选择带文字的对象后，在「开始」中设置文字格式，作用于整个对象。按住 Shift 点选多个对象，用「排列」对齐、等距分布、调整尺寸或翻转。可对表格增加或删除行列。「幻灯片」支持移动、复制、隐藏和分节。网页端在「章节」分组。「设计」「切换」「动画」「放映」提供相应命令。详见[演示操作和多来源编辑接口](docs/presentations.md)。

原生应用在启动时注册一组可用的常用字体。打开字体菜单可按英文名称筛选，用方向键选择、回车确认、Esc 取消。字号菜单也可直接输入 1 到 400 之间的整数磅值。窗口变窄时从「更多」进入剩余命令。网页端布局和可用命令略有不同。

[多来源编辑、审批与验收](docs/editor-transactions.md)说明三个工作区的授权范围、回执、候选预览和撤销行为。

[Office 与 WPS 的 JavaScript 宏调研](docs/js-macros.md)介绍原生 `scoop.v8` 与浏览器 Worker 两种执行环境、权限控制和协作事务。当前版本未启用宏执行。

## 构建原生应用

使用 Scoop 0.1.14、Python 3.11 以上版本、Git 和对应平台的编译环境。Windows 使用 MSVC 开发者终端和 `sco`。Linux 桌面链接依赖和安装包工具见 [CI](.github/workflows/ci.yml)。SDK 缺少 Skia 头文件时，脚本优先读取已解析版本的包缓存，也可以用 `--ui ../scoop-ui` 指定头文件辅助脚本。

```sh
git submodule update --init
python3 scripts/native.py --test
python3 scripts/native.py --build
python3 scripts/native.py --sample text
python3 scripts/native.py --read-only --open report.docx
python3 scripts/native.py --convert input.xlsx output.ods
python3 scripts/native.py --convert input.docx output.pdf
scoop install scoop:scoop-bundle:0.1.1
python3 scripts/native.py --bundle
```

`--sample` 和 `--new` 接受 text、sheet、slides。`--convert` 支持同类格式互转和三种工作区导出 PDF，输出文件必须不存在。也可以从 `build/native-<target>` 直接启动程序。`--smoke` 自动切换并渲染三个工作区和只读视图。用 Ctrl 或 Command 加 0 至 3 切换工作区，加 O 打开、S 保存、Shift+S 另存为。

[Bundle 配置](packaging/Bundle.toml) 供 [本机打包脚本](scripts/package.py) 使用。脚本在当前平台检查转换和实际启动，向 artifacts 输出 Apple Silicon 应用压缩包、Windows x64 NSIS 安装程序或 Linux x64 deb 与 AppImage。macOS 本地包只做临时签名。公开分发使用 [Release 签名与公证流程](docs/release.md)。

### 鸿蒙桌面

面向 HarmonyOS 桌面设备（`2in1`，ARM64），本机使用 HarmonyOS 26 SDK 和 Desktop_2in1 模拟器。系统窗口中的 XComponent 运行与其他桌面端共用的原生 Scoop 编辑器。文件选择、打印、标题栏和演示窗口由 ArkUI 宿主接入。自由窗口模式下，Office 把首页和编辑器工具放进标题栏，保留系统三键、拖动、双击最大化和边框缩放。

```sh
scoopup target add aarch64-unknown-linux-ohos --skip-docs
scoop install scoop:scoop-hmos:0.1.1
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

使用 Node.js、Chrome、Scoop 0.1.14 与 Emscripten 7.0.5。Scoop 需要同时安装本机和 `wasm32-unknown-wasmgc` 两个目标。构建时，`scoop.llm.client` 的编解码代码生成器在本机运行。

```sh
npm ci --ignore-scripts
python3 app/web/build.py build/web
npm test
npm run check -- --all-pages
npm run browser
python3 -m http.server --directory build/web
```

格式和排版回归包括 10 份 DOCX、12 种格式往返，以及后台分页暂停时的编辑与远跳。浏览器验证组合输入、连续输入、撤销重做、保存点和多个工作区之间的状态隔离。

## 界面资源

桌面和网页使用同一组 [Lucide 图标](packaging/Lucide-LICENSE.txt)。源代码已包含生成后的路径，常规构建无需额外下载图标。需要更换图标时见 [生成脚本](scripts/lucide.cjs)。网页内置的 DejaVu 字体与[许可](app/web/fonts/LICENSE)一起存放。

## 代码分层

- [共享模型与格式](vendor/scoop-text) 提供文档历史、协作接口、排版和导入导出。
- [协作编辑](app/collaboration/src) 提供本地用户与 AI 的署名、分工、提交、引用和版本恢复。桌面与网页共用[模型工具和提示词](app/collaboration/src/partner-tools.scoop)，对话不进入文档历史。
- [模型客户端](app/assistant/client.scoop) 在桌面和网页复用协议、工具历史和流式请求。浏览器端在独立 Worker 运行 Wasm 客户端。
- [原生工作区](app/native/src) 分为文字、表格、演示三个模块，窗口负责调度、系统文件对话框和异步读写。关闭前逐文档核对保存点。
- [网页工作区](app/web) 独立管理浏览器输入、下载、后台任务和多工作区交互。网页按发起下载的快照设置保存点。
- [素材声明](NOTICE.md) 和 [发布工作流](.github/workflows/release.yml)。

许可为 MIT 或 Apache-2.0。
