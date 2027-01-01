# 发布 Scoop Office

从 main 分支的 [Release](https://github.com/windoze/scoop-office/actions/workflows/release.yml) 手动运行。版本取自 package.json，必须与 app/native/Cone.toml 和 packaging/Bundle.toml 一致。首次构建会先执行完整 CI，macOS 发布任务读取已验证的 Apple Silicon 原生包。只有签名和公证均成功才会创建版本标签并发布五个文件和 SHA256SUMS。

## 更新线上 WASM

发布成功后，从 `scoop-lang/scoop-text` 的 main 分支运行 [Publish Office Lite](https://github.com/scoop-lang/scoop-text/actions/workflows/publish-word-lite.yml)。填写与本次 Release 一致的 `office_version`，使用不带 v 的版本号。此流程校验正式版的 SHA256SUMS 和静态资源，再更新[在线应用](https://registry.scoop-lang.org/artifacts/office-lite/index.html)及[旧版入口](https://registry.scoop-lang.org/artifacts/word-lite/index.html)。历史资源目录会保留，已打开的标签页可继续工作。

官网发布包的根目录只放 `index.html`，其余资源都放在带内容哈希的 `releases/` 子目录。React 组件的固定入口由 `python3 scripts/package-editor.py` 在独立运行时压缩包内生成。

### 单独更新网页版

只发网页版时，使用通过 [CI](https://github.com/windoze/scoop-office/actions/workflows/ci.yml) 的同一提交及其 `office-wasm` 制品。将压缩包按 `Scoop-Office-0.4.0-wasm.1-wasm.zip` 形式命名，版本号为 `0.4.0-wasm.1`，最后的 `-wasm.zip` 是平台后缀。生成对应的 `SHA256SUMS`。将这两个文件作为该提交的 GitHub 预发布版本发布，保留现有桌面版下载。用上面的 Publish Office Lite 流程上线，`office_version` 填完整预发布版本号。

## 一次性配置

[仓库变量](https://github.com/windoze/scoop-office/settings/variables/actions) 有两项。MACOS_SIGNING_IDENTITY 默认是 `Developer ID Application:`，用于匹配导入的唯一签名身份。MACOS_NOTARY_TIMEOUT 默认是 `35m`。

在 [Actions secrets](https://github.com/windoze/scoop-office/settings/secrets/actions) 用真实值替换以下占位符。请勿提交密钥文件、证书或密码。

| 名称 | 值 |
| --- | --- |
| MACOS_CERTIFICATE_P12_BASE64 | 包含 Developer ID Application 证书和对应私钥的 .p12 文件，按 Base64 编码 |
| MACOS_CERTIFICATE_PASSWORD | 导出该 .p12 时设置的密码 |
| APPLE_API_KEY_ID | App Store Connect 团队 API 密钥的 Key ID |
| APPLE_API_ISSUER_ID | 同一团队的 Issuer ID |
| APPLE_API_KEY_P8_BASE64 | 上述团队密钥的 AuthKey_*.p8 文件，按 Base64 编码 |

签名任务只在 GitHub 托管的临时 macOS 运行器内建立专用钥匙串。脚本检查签名身份，使用 Hardened Runtime 和时间戳签名，提交 Apple 公证，通过后装订并验证凭据。用于本地测试的临时签名包不会作为 Release 下载项发布。

如果只在检查签名配置时失败，补齐上述值后在该运行记录选择 **Re-run failed jobs**。在 GitHub 的重跑期限内可复用同一次运行的构建结果。过期后从同一版本重新发起完整流程。不要把未公证的 CI 输入包手工当作发行版。

[Apple 公证说明](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow) · [GitHub 重跑说明](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)
