<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

## UI conventions

- Use Tailwind CSS for styling and `lucide-react` for icons.
- Use shadcn/ui for UI primitives. Add components only when needed with `vp run ui:add <component>`; do not install the entire component collection.
- Generated UI components belong in `src/components/ui/`. Use `@/` imports and the `cn` helper from `@/lib/utils`.

## Agent 通信与参数处理规范

- 将通信、参数处理和业务执行分开。新增或修改参数时，在独立的参数模块中完成编码、校验与转换，不要混入 UI 组件、通信循环或会话执行逻辑。
- 通信边界接收不可信数据，校验通过后再将类型明确的参数交给业务层。无效参数不得创建会话或触发模型调用；校验错误不得回显请求内容和凭据。
- 分层链路为：前端 → Tauri/Rust → Node agent → 模型。模型调用启用时，Rust 负责账号/模型解析和凭据读取，Node agent 负责提示词、教学模式和附件内容的业务处理；当前收件调试阶段在 Node 接收后停止。

### 目录分类

- `src/features/agent/`：前端发送流程，包括参数快照与编码、发送顺序、通信及响应校验。UI 组件只收集输入和展示状态。
- `src-tauri/src/agent/`：Rust 侧协议校验、请求准备与编排，配合原生通信层管理 Node 子进程、管道、超时和响应路由。
- `shared/`：跨层共享的数据契约，Rust 的序列化结构须与之保持一致，避免各层重复定义 TypeScript 消息契约。

Node Agent 按以下职责分类：

- `agent/src/agents/`：Agent 定义与配置，按具体助手组织。
- `agent/src/prompts/`：系统指令与教学模式等提示词。
- `agent/src/runtime/`：会话、历史、请求去重、执行调度、模型输入转换及执行错误处理。
- `agent/src/ipc/`：进程通信、协议解析、独立的参数校验、请求分发与收件日志。

新增文件按目录职责归类，不维护逐文件职责清单；只有实际实现新能力时才增加目录。单元测试与对应模块放在同一目录。

Agent 源码和测试中的本地模块导入统一使用别名：`@agent/…` 指向 `agent/src/`（含同目录导入），`@shared/…` 指向仓库级 `shared/`。第三方依赖和 Node 内置模块保留包名。运行入口通过 tsx 加载 Agent 的 TypeScript 配置，测试解析须与之保持一致；前端源码继续使用 `@/`。用于定位配置和子进程入口的文件 URL 不属于模块导入，仍按实际文件位置解析。

### 依赖边界

- `ipc/` 校验参数后交给 `runtime/`，由运行时使用 `agents/` 和 `prompts/`；响应经 IPC 和 Rust 返回前端。
- `agents/`、`prompts/`、`runtime/` 的实现不依赖 `ipc/`，不直接读写进程管道；集成测试可以跨层验证。
- Rust 通信层与 Node `ipc/` 不拼接提示词、不转换模型输入、不解释教学模式；参数处理保持独立，不混入通信循环或业务执行逻辑。
- 连接凭据与消息参数分开，不返回前端、不写入日志或会话历史。

### 当前阶段：仅接收参数，暂停模型调用

- 在用户明确要求恢复前，发送链路只允许接收、记录参数和返回 `received` 回执，`modelCalls` 必须为 `0`。不得创建 Runner 或调用计费模型 API；旧 `generate` 信封也不得触发模型执行。
- Rust 原样转发业务参数，不自动选择模型、不读取 API Key，不要求先配置模型即可发送。
- 日志在 Node 的 `agent/src/ipc/` 中独立处理，只打印校验后的消息参数（含附件参数），使用 stderr 和 `[agent:received]` 前缀。stdout 仅输出协议响应；连接凭据不得进入日志。
- 前端收到回执后结束发送状态，明确显示已接收且模型调用暂停，不能伪装成模型回答。

### 修改与验证要求

- 保持每次发送的参数快照、同会话顺序、跨会话并发、请求去重和响应关联；后续输入不得改变正在执行的请求。
- 修改协议或参数时，同步检查前端编码、Rust 转发、Node 校验和响应解析，并在对应边界补充有意义的验证。
- 涉及 agent TypeScript 时，除通用检查外运行 `vp run --filter @rawer/agent typecheck`；涉及 Rust 通信时运行 `cargo fmt --manifest-path src-tauri/Cargo.toml --check` 和 `cargo test --manifest-path src-tauri/Cargo.toml --lib`。模型调用测试使用模拟响应。
- 长期开发约束维护在 `AGENTS.md`；README 保留使用与运行说明。可复用的操作流程再封装为 skill，避免多处重复维护同一规范。
