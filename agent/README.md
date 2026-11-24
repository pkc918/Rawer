# Agent 会话与回答

当前处于**收件调试阶段，模型调用已暂停**。点击发送后，链路为：React → Tauri `send_to_agent` → Rust 原样转发 → Node 校验并打印参数 → 返回 `received` 回执。

不需要配置 API Key 或选择模型；“自动选择”以 `model: null` 原样传递。界面显示“已接收，模型调用已暂停”。现有模型执行代码保留供模拟测试使用，桌面端和 stdio 入口均不会调用它；旧 `generate` 信封也只会收到接收确认。

运行桌面开发进程的终端会显示 Node stderr 日志，格式为 `[agent:received] {消息参数 JSON}`，包含 requestId、conversationId、photoId、prompt、model、teachingMode 和 attachments（含 Base64 内容）。连接凭据不会打印。stdout 仅用于每行一个 JSON 的协议响应。

可以通过 `vp run agent --stdio` 手动启动，将下面的单行 JSON 写入 stdin，观察 stderr 日志和 stdout 回执：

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

共享数据契约在 `shared/agent-protocol.ts`。同一会话保留每次发送的参数快照，相同 requestId 不重复入队；历史保存在进程内存中，重启后清空。附件总大小上限为 32 MB。

开发规范与模块职责见仓库根目录的 [AGENTS.md](../AGENTS.md#agent-通信与参数处理规范)。

验证：`vp test`、`vp run --filter @rawer/agent typecheck`，以及 `cargo test --manifest-path src-tauri/Cargo.toml --lib`。自动测试使用模拟模型和模拟 HTTP 响应，覆盖真实 Node 子进程，不消耗模型额度。
