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

The frontend provides an app shell with a draggable topbar, a navigation area,
and an empty product workspace. Tailwind CSS is configured through
`@tailwindcss/vite` and `src/App.css`; icons can be imported from `lucide-react`.

The app starts one persistent Node CLI process with `--stdio`. The Rust
`send_to_agent` command sends a JSON string followed by a newline over stdin,
and Node prints `[agent] Received: ...` in the same terminal. The Node process
is stopped when the app exits. The frontend has no message controls yet.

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

## UI components

Use shadcn/ui for UI primitives and add each component only when it is needed:

```sh
vp run ui:add button
```

The command downloads the selected component into `src/components/ui/` and
installs its dependencies. Configuration lives in `components.json`, with Zinc
theme tokens in `src/App.css`, the `@/` alias pointing to `src/`, and `cn` in
`src/lib/utils.ts`. The current UI uses Button, Avatar, Tooltip, Scroll Area, and Dropdown Menu;
additional components are downloaded only when needed.

## Native window appearance

Theme changes also synchronize the native window and WebView backgrounds with
the `--shell` color in `src/App.css`. Keep the matching colors in
`src-tauri/src/window.rs` in sync when changing the shell palette.

On macOS, double-clicking the custom topbar uses an `NSAnimationContext` frame
animation so WebView layout can update during maximize and restore. This is an
application-level workaround for [Tao's titlebar zoom issue](https://github.com/tauri-apps/tao/pull/1207).
Native fullscreen controls retain their system behavior. Restart Tauri after
changing native window code.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
