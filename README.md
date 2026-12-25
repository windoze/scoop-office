# Scoop Office

[![CI](https://github.com/windoze/scoop-office/actions/workflows/ci.yml/badge.svg)](https://github.com/windoze/scoop-office/actions/workflows/ci.yml)

在一个窗口里编辑文档、工作簿和演示文稿。桌面应用使用 Scoop UI、原生窗口和 Skia，直接编译为机器码，可离线工作。浏览器使用独立的 WasmGC 构建。两者共享文字编辑模型、排版引擎和 Office 格式库。

[在线使用 Scoop Office](https://registry.scoop-lang.org/artifacts/office-lite/index.html) · [下载桌面版](https://github.com/windoze/scoop-office/releases/latest)

![Scoop Office 起始页](docs/home.png)

## 打开和保存

可以新建空白文件、打开工作区里的示例，网页端还支持把本地文件拖到起始页。文字、表格、演示各保留一个会话。从左上角返回起始页可以查看各自的未保存状态。桌面端用系统对话框另存为，网页端下载副本。打开文件的大小上限为 128 MiB。WPS 模板 WPT、ETT、DPT 会分别作为 WPS、ET、DPS 副本打开，保存时保留原模板。

| 工作区 | 可打开和生成 | 常用功能 |
| --- | --- | --- |
| [文字](docs/text.png) | DOCX、DOC、ODT、WPS | 分页、查找替换、表格、浮图和嵌入组件、样式与列表、公式、批注、修订与校对 |
| [表格](docs/sheet.png) | XLSX、XLS、ODS、ET | 工作表和行列编辑、数字与条件格式、跨表公式、动态数组、透视表、可编辑的 XLSX 图表 |
| [演示](docs/slide.png) | PPTX、PPT、ODP、DPS | 分节、主题和版式、多对象排列、表格、动画、切换、演讲备注与放映 |

桌面和网页都支持只读。文字工作区优先排版可见页，其余部分由后台任务继续处理。桌面使用系统字体，网页文字工作区内置 Noto Sans CJK SC、DejaVu Sans、DejaVu Serif 和 DejaVu Sans Mono。字体不同会影响换行和分页。网页还可以导入和下载 Word Lite 源文件、导出单页 PNG。可用 `?app=text`、`?app=sheet`、`?app=slide` 直达网页工作区，附加 `&readonly=1` 进入只读。

**请保留原件。** 保存会按模型重新生成文件，部分复杂样式、域、修订、嵌入对象和厂商扩展可能丢失。只处理可识别的 WPS 兼容格式，不执行宏或 ActiveX。浏览器显示下载请求并不代表文件已写入磁盘。会话保存在内存中，关闭前请保存。

## 使用功能区

在支持扩展标题栏的 macOS 和 Windows 窗口中，工作区切换、文档名、保存和阅读模式与系统窗口按钮共用一行。拖动文档名或空白处移动窗口，双击切换最大化。Linux 保留 GTK 系统标题栏。

- **文字**　选中文字后打开[字体菜单](docs/font-menu.png)更改字体。光标处没有选区时，选择会应用到后续输入。状态栏显示选区字符数，点「整页」查看完整页面。工具栏也提供剪切、复制、粘贴、格式刷、段落对齐、行距、列表和清除格式。查找支持区分英文大小写、全词匹配和单处替换。保存为 DOCX 可以保留书签、批注及文字插入和删除修订，重新打开后仍可接受或拒绝。
- **表格**　在名称框输入 `E3:E8`，切换到「数字」设置货币或小数位，在「图表」插入图表。编辑公式时可拖选引用区域。选区状态栏显示平均值、计数和求和。详见[工作簿操作和兼容范围](docs/spreadsheets.md)。
- **演示**　选择带文字的对象后，在「开始」中设置文字格式，作用于整个对象。按住 Shift 点选多个对象，用「排列」对齐、等距分布、调整尺寸或翻转。可对表格增加或删除行列。「幻灯片」支持移动、复制、隐藏和分节。网页端在「章节」分组。「设计」「切换」「动画」「放映」提供相应命令。详见[演示操作和多来源编辑接口](docs/presentations.md)。

原生应用在启动时注册一组可用的常用字体。打开字体菜单可按英文名称筛选，用方向键选择、回车确认、Esc 取消。字号菜单也可直接输入 1 到 400 之间的整数磅值。窗口变窄时从「更多」进入剩余命令。网页端布局和可用命令略有不同。

[多来源编辑、审批与验收](docs/editor-transactions.md)说明三个工作区的授权范围、回执、候选预览和撤销行为。

[Office 与 WPS 的 JavaScript 宏调研](docs/js-macros.md)介绍原生 `scoop.v8` 与浏览器 Worker 两种执行环境、权限控制和协作事务。当前版本未启用宏执行。

## 构建原生应用

使用 Scoop 0.1.12、Python 3.11 以上版本、Git 和对应平台的编译环境。Windows 使用 MSVC 开发者终端和 `sco`。Linux 桌面链接依赖和安装包工具见 [CI](.github/workflows/ci.yml)。SDK 缺少 Skia 头文件时，脚本优先读取已解析版本的包缓存，也可以用 `--ui ../scoop-ui` 指定头文件辅助脚本。

```sh
git submodule update --init
python3 scripts/native.py --test
python3 scripts/native.py --build
python3 scripts/native.py --sample text
python3 scripts/native.py --read-only --open report.docx
python3 scripts/native.py --convert input.xlsx output.ods
scoop install scoop:scoop-bundle:0.1.1
python3 scripts/native.py --bundle
```

`--sample` 和 `--new` 接受 text、sheet、slides。`--convert` 限同类格式，输出文件必须不存在。也可以从 `build/native-<target>` 直接启动程序。`--smoke` 自动切换并渲染三个工作区和只读视图。用 Ctrl 或 Command 加 0 至 3 切换工作区，加 O 打开、S 保存、Shift+S 另存为。

[Bundle 配置](packaging/Bundle.toml) 供 [本机打包脚本](scripts/package.py) 使用。脚本在当前平台检查转换和实际启动，向 artifacts 输出 Apple Silicon 应用压缩包、Windows x64 NSIS 安装程序或 Linux x64 deb 与 AppImage。macOS 本地包只做临时签名。公开分发使用 [Release 签名与公证流程](docs/release.md)。

## Web 构建和验证

使用 Node.js、Chrome、Scoop 的 wasm32-unknown-wasmgc 目标与 Emscripten 7.0.5。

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
- [原生工作区](app/native/src) 分为文字、表格、演示三个模块，窗口负责调度、系统文件对话框和异步读写。关闭前逐文档核对保存点。
- [网页工作区](app/web) 独立管理浏览器输入、下载、后台任务和多工作区交互。网页按发起下载的快照设置保存点。
- [素材声明](NOTICE.md) 和 [发布工作流](.github/workflows/release.yml)。

许可为 MIT 或 Apache-2.0。
