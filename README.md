# Scoop Office

[![CI](https://github.com/windoze/scoop-office/actions/workflows/ci.yml/badge.svg)](https://github.com/windoze/scoop-office/actions/workflows/ci.yml)

在一个窗口里编辑文档、工作簿和演示文稿。桌面应用使用 Scoop UI、原生窗口和 Skia，直接编译为机器码，可离线工作。浏览器使用独立的 WasmGC 构建。两者共享文字编辑模型、排版引擎和 Office 格式库。

![Scoop Office 起始页](docs/home.png)

## 打开和保存

可以新建空白文件、打开工作区里的示例，网页端还支持把本地文件拖到起始页。文字、表格、演示各保留一个会话。从左上角返回起始页可以查看各自的未保存状态。桌面端用系统对话框另存为，网页端下载副本。文件大小上限为 64 MiB。

| 工作区 | 可打开和生成 | 常用功能 |
| --- | --- | --- |
| [文字](docs/text.png) | DOCX、DOC、ODT、WPS | 分页、查找替换、表格、浮图和嵌入组件、样式与列表、公式、批注、修订与校对 |
| [表格](docs/sheet.png) | XLSX、XLS、ODS、ET | 多工作表、单元格编辑、合并、样式、跨表公式和重算 |
| [演示](docs/slide.png) | PPTX、PPT、ODP、DPS | 幻灯片增删、图形和文字、图片、备注与放映 |

桌面和网页都支持只读。文字工作区优先排版可见页，其余部分由后台任务继续处理。桌面使用系统字体，网页内置 Noto Sans CJK SC，换行和分页可能有差异。网页还可以导入和下载 Word Lite 源文件、导出单页 PNG。可用 `?app=text`、`?app=sheet`、`?app=slide` 直达网页工作区，附加 `&readonly=1` 进入只读。

**请保留原件。** 保存会按模型重新生成文件，部分复杂样式、域、修订、嵌入对象和厂商扩展可能丢失。只处理可识别的 WPS 兼容格式，不执行宏或 ActiveX。浏览器显示下载请求并不代表文件已写入磁盘。会话保存在内存中，关闭前请保存。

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

## 代码分层

- [共享模型与格式](vendor/scoop-text) 提供文档历史、协作接口、排版和导入导出。
- [原生工作区](app/native/src) 分为文字、表格、演示三个模块，窗口负责调度、系统文件对话框和异步读写。关闭前逐文档核对保存点。
- [网页工作区](app/web) 独立管理浏览器输入、下载、后台任务和多工作区交互。网页按发起下载的快照设置保存点。
- [素材声明](NOTICE.md) 和 [发布工作流](.github/workflows/release.yml)。

许可为 MIT 或 Apache-2.0。
