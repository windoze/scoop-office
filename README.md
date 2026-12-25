# Scoop Office

[![CI](https://github.com/windoze/scoop-office/actions/workflows/ci.yml/badge.svg)](https://github.com/windoze/scoop-office/actions/workflows/ci.yml)

在一个窗口里编辑文档、工作簿和演示文稿。Windows、macOS、Linux 与浏览器使用相同的 Scoop WasmGC 引擎、Skia 渲染器和中文字体。桌面包内含 Electron，安装后可离线使用。

![Scoop Office 起始页](docs/home.png)

## 打开和保存

可以新建空白文件、打开工作区里的示例，或把本地文件拖入窗口。文字、表格、演示各保留一个会话。从左上角返回起始页可以查看各自的未保存状态。桌面端用系统对话框另存为，网页端下载副本。文件大小上限为 64 MiB。

| 工作区 | 可打开和生成 | 常用功能 |
| --- | --- | --- |
| [文字](docs/text.png) | DOCX、DOC、ODT、WPS | 分页、查找替换、表格、浮图和嵌入组件、样式与列表、公式、批注、修订与校对 |
| [表格](docs/sheet.png) | XLSX、XLS、ODS、ET | 多工作表、单元格编辑、合并、样式、跨表公式和重算 |
| [演示](docs/slide.png) | PPTX、PPT、ODP、DPS | 幻灯片增删、图形和文字、图片、备注与放映 |

文字还可打开和下载 Word Lite 源文件、导出单页 PNG。工具栏的只读模式作用于三个工作区。编辑和只读都优先渲染可见页，独立 Worker 继续向后分页。网页可用 `?app=text`、`?app=sheet`、`?app=slide` 直达编辑器，附加 `&readonly=1` 进入只读。桌面可传入文件路径及 `--read-only`。

当前实现继承 Office Lite 的格式范围。**请保留原件。** 保存会按模型重新生成文件，部分复杂样式、域、修订、嵌入对象和厂商扩展可能丢失。只处理可识别的 WPS 兼容格式，不执行宏或 ActiveX。浏览器显示下载请求并不代表文件已写入磁盘。会话保存在内存中，关闭前请保存。

## 从源码构建

需要 Git、Python 3.13、Node.js 26、Scoop 0.1.12 和 Emscripten 7.0.5。请确保 `emcc` 和 Python 3.13 在 PATH 中。首次构建会下载带校验的字体和 Scoop 依赖。已安装的桌面应用无需这些工具。

```sh
git clone --recurse-submodules https://github.com/windoze/scoop-office.git
cd scoop-office
npm ci --ignore-scripts
scoopup target add wasm32-unknown-wasmgc
python3.13 app/web/build.py build/web
python3.13 -m http.server 8000 --bind 127.0.0.1 --directory build/web
```

用支持 WasmGC 的 Chrome 或 Edge 打开 [本地站点](http://127.0.0.1:8000/)。静态部署时上传整个 `build/web`，服务器要按 JavaScript 提供 .mjs，按 application/wasm 提供 .wasm。只改界面时可用 `python3.13 scripts/restage.py` 更新本地站点。完全重编译请给 build.py 指定空目录。已有克隆使用 `git submodule update --init` 获取依赖。

### 桌面

```sh
node node_modules/electron/install.js
npm start
npm run bundle
```

完整套件的 [bundle 配置](packaging/bundle.yml) 和 [跨平台脚本](scripts/package.mjs) 在目标平台打包。CI 在 Linux 编译一次 Wasm，再把同一个站点装入三个系统的包。Windows 本机构建也可直接解压 CI 的 Wasm ZIP 到 build/web，运行 `npm ci --ignore-scripts` 和 `node scripts/package.mjs`。

| 平台 | 输出 |
| --- | --- |
| Windows x64 | NSIS 安装程序 |
| macOS Intel 和 Apple Silicon | Universal .app，发布时签名、公证并打 ZIP |
| Linux x64 | AppImage 和 deb |
| WebAssembly | 独立静态站点 ZIP |

### 命令行和原生工具

```sh
npm run convert -- input.xlsx output.ods
python3.13 scripts/native.py --test
python3.13 scripts/native.py --bundle
```

完整桌面程序支持 `--convert input.xlsx output.ods`。输入与输出需同类，目标文件必须不存在。可选的原生文字工具直接调用固定版本的 [原生编辑器与性能测试](https://github.com/scoop-lang/scoop-text/tree/247e4792b4e8918b413409da0b4fbefa7600b250/examples/word-lite)。它使用 [Scoop Bundle 配置](packaging/Bundle.toml)，需安装 scoop-bundle 0.1.1，产物位于 dist/native。可使用 `--open`、`--read-only`、`--preview`、`--convert` 及原有基准参数。

## 验证与发布

```sh
npm test
npm run check -- --all-pages
npm run browser
npm run smoke
```

格式和排版回归包括 10 个 DOCX 样本、12 种格式往返、后台分页暂停时的输入与远跳，以及两份长文档的逐页正文比较。动态页脚不参与预览比较。单表和混合文档在原生字体下分别为 347 页和 144 页，网页及完整桌面包使用 Noto Sans CJK SC，分别为 376 页和 160 页。浏览器测试使用本地 Chrome。桌面测试在临时目录操作，用测试对话框验证取消保存、保存和重新打开。

[发布说明与签名配置](docs/release.md) · [CI](.github/workflows/ci.yml) · [Release](.github/workflows/release.yml)

## 代码分层

- `vendor/scoop-text` 固定上游提交，提供 Office 格式库、共享文字模型与命令。排版框架不包含本应用的菜单、模板或系统对话框。
- `app/web/src` 为 Scoop 命令和分页适配层。构建只在临时目录组合共享源码，并用 stationery.patch 去掉示例的页眉页脚标识。
- `app/web/web` 负责工作区、可见页调度、表格和演示交互。每次发布用内容摘要生成新的静态资源目录。
- `desktop` 负责本地资源协议、受限的文件接口、窗口与菜单。渲染进程没有 Node.js 文件权限。

许可为 MIT 或 Apache-2.0。第三方声明见 [NOTICE](NOTICE.md)。
