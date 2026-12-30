# scoop.llm.compat

面向 `scoop.llm.client` 0.2.0 的独立协议扩展。此库不依赖文档编辑器。凭据、模型选择、工具执行权限、对话轮数和取消由调用方管理。

- `compatibleOpenAiChat()` 使用客户端的 `ChatProtocol` 和 `OpenAiChatDialect`。兼容网关流式发送的 `reasoning_content` 作为推理内容解码，后续请求不回放该字段。其他未知增量仍遵循客户端的历史保留规则。
- `replayableJsonCalls(response, dialect)` 检查唯一且完整的候选项。含工具调用时要求有同一协议的历史，逐个验证引用、唯一非空 ID 和已成功解码的 JSON 参数。整批通过后再用客户端的 `toInput()` 追加历史，保留服务端工具名、原始参数和引用。缺少历史、混入未识别调用或遇到损坏参数时整批拒绝。
- `modelBaseUrl(endpoint, gateway)` 为 `generationUrl` 生成 HTTP 或 HTTPS 基地址。根地址默认使用 `/v1`，完整路由保留其父路径。Anthropic Bearer 网关的前缀按需补充 `/v1`，明确指定的 `/messages` 地址保持原路径。地址中禁止用户信息、查询和片段。

在仓库根目录运行 `scoop test app/assistant/scoop.llm.compat --release --offline` 和 `node --test tests/assistant-endpoints.test.mjs`。两端使用[同一份地址样例](tests/endpoints.json)，流式解码与工具回放测试使用内存中的模拟响应，无需模型账户。
