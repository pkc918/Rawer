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
`src/lib/utils.ts`. The current UI uses Button, Avatar, Tooltip, Scroll Area,
Dropdown Menu, Card, Input, Dialog, Alert Dialog, Checkbox, and Slider;
additional components are downloaded only when needed.

## Project workspace prototype

The homepage and project photo browser live in `src/features/projects/`.
`HomePage` composes the recent-project panel and project cards, with search/sort
controls in its full project view. Folder covers, empty states, project creation, and photo tiles are separate
components built with shadcn primitives where appropriate.

The homepage lists the six most recently modified projects with modification
dates and a link to the full project page. The project page retains all projects,
search, and sorting. Creating, renaming, importing, or removing photos updates a
project's modification time; opening or previewing does not.

All pages use `PageLayout` for fixed 20px padding and `PageHeader` for a shared
18px title in the upper-left corner, with page actions aligned to the right.

Five demo projects bundle actual camera originals: Canon EOS 5D (CR2), Canon EOS
R6 (CR3), Nikon D70 (NEF), Sony α7S (ARW), and the user-provided Sony α6400 (ARW),
about 58 MiB total. First use imports
them through the normal photo library; later launches reuse the saved assets.
Existing JPEG demo references migrate automatically while preserving user imports,
custom project names, their saved edits, and deletions. Replacement demo originals
start with default adjustments rather than inheriting edits from the old JPEGs.
Project assets and edit parameters
are persisted in the native photo library (IndexedDB in the browser). Desktop
RAW imports keep the original and extract embedded previews for browsing;
opening the editor develops the sensor data through the RAW engine described
below. Unsupported files retain their originals and report a development error.
Demo photo credits are in `src/assets/demo/README.md`.

Project cards and the project page have an actions menu for renaming and deleting
projects. Renaming edits the name inline: Enter or blur saves, Escape cancels,
and blank names keep the previous name. Deletion requires confirmation, leaves original photo files untouched,
removes obsolete navigation entries, and releases imported preview URLs.

Photo tiles show the file extension on a dark overlay when hovered or focused.
Their delete button removes the selected photo after confirmation and releases
its temporary preview URL. Original files are retained, and project covers
automatically use the next available preview.

## Photo editor prototype

### RAW color engine

The desktop editor now develops RAW sensor data through the independent
`src-tauri/crates/rawer-engine` library. Its v1 working space is scene-linear
Rec.2020/D65 in f32; exposure, relative white balance, tonal controls, saturation
and vibrance share one versioned color contract for preview and export. After a
one-time linear pixel transfer, WebGL2 renders edits locally without per-slider
PNG encoding or IPC. The canvas, active thumbnail and histogram share the same
frame; Rust retains full-resolution export and a CPU preview fallback. RAW editing
uses a developed baseline rather than the camera's embedded JPEG. Native exports
are full-resolution 16-bit sRGB PNGs in the system Pictures/Rawer directory.
See [the engine contract](docs/color-engine.md) for the exact formulas, standards,
architecture, camera limitations, validation commands and future extensions.
Canon CR2/CR3 is the initial compatibility focus; individual camera modes still
depend on rawler support and available calibration. Browser RAW development is
not available. Ordinary image previews keep the existing CSS pipeline.

Double-click a project photo to open it in the editor with the project's filmstrip.
Single-click selects a photo; use checkboxes, Command/Ctrl-click, or Shift-click
for multiple photos, then choose Edit selected. Edit all opens the entire project.
Space previews a selected ordinary image. The sidebar Edit item and homepage
Continue editing action resume the last photo and selection for that project.

The editor has no page header or bottom toolbar. Its infinite canvas supports
pointer-centered wheel zoom, dragging with the primary or middle mouse button,
Shift-wheel panning, touch pinch, and native WKWebView trackpad pinch. Double-click
or press 0 to fit the image, 1 for 100%, and +/- to zoom. Canvas navigation stays
inside the viewport and never scrolls the app. The bottom filmstrip contains only
photo thumbnails, with large file-extension overlays on hover. The parameter
panel scrolls independently. Arrow keys navigate photos, while arrow keys on
sliders adjust their values. Exposure, contrast, and saturation currently
use CSS filters for ordinary image previews, with per-photo reset and original
comparison. Project edit parameters are persisted and update its modified time;
direct local editing keeps its selection and parameters in the current session.
RAW uses the native pipeline above. All adjustment panels remain visible; the
remaining advanced controls currently provide UI interactions without image
processing. Batch synchronization and those processing implementations are future work.

Homepage imports create a new project. Imports inside a project append photos to
that project. The topbar history buttons and sidebar home button navigate between
these views. Native file-drop interception is disabled so HTML file drops reach
the workspace; restart Tauri after this window configuration changes.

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
