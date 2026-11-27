# Agent

在项目根目录用 Node.js 26 和 Vite+ 开发或打包桌面端。

```sh
vp run tauri dev
vp run tauri build --ci
```

这两个命令会为当前平台和架构构建独立的 `rawer-agent` 可执行文件。桌面安装包内含该文件，用户可以直接打开 Rawer，无需单独安装 Node.js。单独运行 `cargo test --manifest-path src-tauri/Cargo.toml --lib` 前，先在项目根目录运行 `vp pack` 生成 sidecar。

macOS 打包时，`--ci` 会跳过设置 DMG Finder 窗口布局的脚本。本地测试包可以在命令前加 `APPLE_SIGNING_IDENTITY=-`。如果编译已成功，只需用 `APPLE_SIGNING_IDENTITY=- vp run tauri bundle --bundles app,dmg --ci` 重新封装。

Agent 使用 Rawer 模型设置中的账号和模型。先保存并启用账号、更新模型列表，再在 AI 调色侧栏选择同时支持图片输入和工具调用的 OpenAI 兼容聊天模型并发送消息。自动选择依据已有聊天模型列表，无法保证模型具备视觉能力；不支持图片时请手动切换模型。

回答通过流式通道返回，模型调用失败会显示错误。

发送时自动附带当前效果的 JPEG 预览和完整调色参数，RAW 原文件始终留在本地。预览最长边不超过 1600 像素、单张不超过 2 MB；每轮更新后的预览也会发送给所选模型。

Agent 调整参数后会获取编辑器实际渲染的新预览并自动检查，最多生成三轮调整预览，再给出最终结论。中间效果会显示在预览区，完成后一次保存到编辑历史，可一次撤销。若照片期间被手动修改或移除，会停止应用结果并提示重新发送；失败时不保存中间调整。
