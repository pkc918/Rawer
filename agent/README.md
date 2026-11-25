# Agent

当前使用模拟文本验证流式通信，不调用模型 API，也不要求配置模型账号。

前端消息经 Rust 传入 Node，Node 每隔 100 毫秒输出一段模拟文本，Rust 通过 Tauri Channel 转发前端。回答中会明确标注为模拟内容。
