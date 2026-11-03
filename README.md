# Tauri + React + Typescript

This template should help get you started developing with Tauri, React and Typescript in Vite.

## Agent CLI demo

`agent/` is an independent Node.js CLI package with a TypeScript entry point at
`agent/src/index.ts`. It currently prints a demo message; the OpenAI Agents SDK
can be added here later.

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
