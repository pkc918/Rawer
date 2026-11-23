# Agent 会话与回答

桌面端 Send 的链路为：React → Tauri `send_to_agent` → Rust 选择账号并读取凭据 → Node `AgentInbox` → Runner → 模型 → 对应消息的回答。

- 点击 Send 时固定 requestId、conversationId、photoId、prompt、供应商账号与模型、教学模式和附件内容。之后修改输入或选项只影响下一次 Send。
- 附件以 Base64 传递实际内容，单次发送的附件总大小上限为 32 MB。
- 同一会话的消息按发送顺序执行；不同会话的 Agent 和 `MemorySession` 历史独立，允许并发回答。相同 requestId 不会重复执行模型请求。
- 首次 Send 创建 Agent；后续 Send 在本轮开始时修改同一实例的模型和教学指令。新请求入队不会修改正在回答的 Agent。prompt、照片标识、账号与附件保存在每轮快照中，用户 prompt 不会拼入系统指令。
- 界面显示生成中、完整回答或错误，并用 requestId、conversationId 匹配对应消息，不覆盖正在编辑的新内容。当前使用完整文本返回，尚非逐字流式输出。
- 仅原生层按需读取选中账号的 API Key；凭据经子进程管道传给本轮 Runner，不返回前端、不写入日志或历史。模型 SDK 的 tracing 关闭。
- 历史保存在进程内存中，重启后清空；失败的一轮回滚上下文，避免污染之后的回答。单轮模型调用最多四个步骤，120 秒中止超时调用。
- “自动选择”由原生层从已启用账号的已保存模型目录选择合适的聊天模型；没有可用模型时提示配置或手动选择，不会临时发起模型发现请求。
- 支持常见图片和 UTF-8 文本附件，实际可用性取决于模型能力；其他附件会明确报错。照片 ID 本身不会让模型看到当前照片，只有显式提供的图片附件会作为图像输入；当前尚无自动照片编辑工具。

可以通过 `vp run agent --stdio` 手动启动。每行一个请求 JSON，每行一个响应；stdout 仅用于协议输出。原生层发送 `generate` 信封，内含已解析模型的请求和本轮连接凭据，成功返回 `completed` 回答。以下裸 `send` 仍作为不调用模型的收件诊断协议使用：

```json
{
  "type": "send",
  "requestId": "request-1",
  "conversationId": "conversation-1",
  "photoId": "photo-1",
  "prompt": "温暖的胶片感",
  "model": null,
  "teachingMode": true,
  "attachments": []
}
```

回执：

```json
{
  "type": "received",
  "requestId": "request-1",
  "conversationId": "conversation-1",
  "messageCount": 1,
  "modelCalls": 0
}
```

共享数据契约在 `shared/agent-protocol.ts`；Node 负责校验、会话历史和模型执行，Rust 负责账号选择、凭据、子进程和响应分发。桌面端不会使用 `.env`；`config.ts` 仅供本地诊断脚本使用。

验证：`vp test`、`vp run --filter @rawer/agent typecheck`，以及 `cargo test --manifest-path src-tauri/Cargo.toml --lib`。自动测试使用模拟模型和模拟 HTTP 响应，覆盖真实 Node 子进程，不消耗模型额度。
