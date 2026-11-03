# Tauri + React + Typescript

This template should help get you started developing with Tauri, React and Typescript in Vite.

## Agent CLI demo

`agent/` is an independent Node.js CLI package with a TypeScript entry point at
`agent/src/index.ts`. The OpenAI Agents SDK can be added here later.

Start the desktop demo from a terminal:

```sh
vp install
vp run tauri dev
```

The app starts one persistent Node CLI process with `--stdio`. Enter text in the
page and click **发送到 Node CLI**. Tauri sends it as a JSON string followed by a
newline over stdin, and Node prints `[agent] Received: ...` in the same terminal.
Messages may contain newlines. The Node process is stopped when the app exits.

This is a local development demo using Node on `PATH` and the repository's TS
source. Packaging Node and distributing the agent with the app is a later step.
After changing agent code, restart Tauri to restart the Node process.

Use Node.js >=22.18 to run TypeScript directly:

```sh
vp install
vp run agent
vp run agent Hello Rawer
vp run agent -- --help
```

For watch mode or type checking:

```sh
vp run --filter @rawer/agent dev
vp run --filter @rawer/agent typecheck
```

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
