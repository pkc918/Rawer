# Contributing to Rawer

Thanks for your interest in improving Rawer. This guide covers the development workflow, repository conventions, and checks expected before opening a pull request.

For product usage and supported formats, see [README.md](README.md) and [README.zh-CN.md](README.zh-CN.md).

## Before you start

- Search existing issues before opening a new one.
- Use the Bug report or Feature request issue template when applicable.
- Open an issue before starting a large feature, architectural change, or dependency upgrade.
- Keep each pull request focused on one problem or feature.
- Do not disclose security vulnerabilities in a public issue.

## Ways to contribute

- Report reproducible bugs with logs, screenshots, OS details, and the Rawer version.
- Suggest focused feature improvements with a clear use case.
- Improve documentation, translations, examples, and developer tooling.
- Submit fixes and features with tests where appropriate.

## Development setup

### Prerequisites

- Node.js 26
- [Vite+](https://viteplus.dev/) (`vp`)
- Rust stable and Cargo
- Git

Platform requirements:

- **macOS:** Xcode Command Line Tools.
- **Windows:** Visual Studio C++ Build Tools and WebView2.
- **Linux:** WebKitGTK and the other native packages used by the release workflow:

```sh
sudo apt-get update
sudo apt-get install -y \
  libwebkit2gtk-4.1-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libssl-dev \
  libfuse2 \
  patchelf \
  rpm \
  xdg-utils
```

### Install dependencies

```sh
git clone https://github.com/pkc918/Rawer.git
cd Rawer
vp install
```

Run `vp install` again after pulling dependency or workspace changes.

### Run the app

```sh
vp run tauri dev
```

The build generates an Agent sidecar for the current platform and architecture. Build each sidecar natively on its target platform.

### Build an installer

```sh
vp run tauri build --ci
```

On macOS, local builds use ad-hoc signing by default. They are not notarized by Apple, so downloaded builds can require a Gatekeeper bypass.

## Repository guide

- `src/`: React application, editor UI, and frontend feature logic.
- `src/components/ui/`: shadcn/ui primitives.
- `src/features/agent/`: frontend Agent request preparation, ordering, transport, and response validation.
- `shared/`: cross-layer contracts shared by frontend, Rust, and the Node Agent.
- `agent/`: Node Agent runtime, prompts, tools, and IPC handling.
- `src-tauri/`: Tauri shell, Rust commands, native processing, and packaging configuration.
- `src-tauri/crates/`: Rawer's Rust processing crates.
- `docs/`: technical notes for editing and color-processing behavior.
- `AGENTS.md`: repository-specific constraints for code changes and Agent communication.

Read `AGENTS.md` before changing the Agent pipeline, Rust communication layer, or cross-layer contracts.

## Coding guidelines

- Follow the existing structure and naming conventions; keep diffs focused.
- Use Tailwind CSS for styling and `lucide-react` for icons.
- Use shadcn/ui primitives from `src/components/ui/` and the `cn` helper from `@/lib/utils`.
- Add a shadcn component only when needed:

```sh
vp run ui:add <component>
```

- Frontend imports use the `@/` alias.
- Agent TypeScript uses camelCase filenames and relative imports with the `.ts` extension.
- Import shared contracts through the `@rawer/shared` package entry point.
- Do not duplicate protocol contracts across TypeScript and Rust.
- Keep parameter parsing, transport, and business execution separated.
- Validate untrusted data at communication boundaries.
- Never commit API keys, credentials, private photos, local model configuration, or generated build output.
- Update documentation when behavior, supported input, or developer workflow changes.
- Add tests next to the module they cover.

## Checks before submitting

Run the relevant checks from the repository root:

```sh
vp check
vp test
```

For Agent TypeScript changes:

```sh
vp run --filter @rawer/agent typecheck
```

For Rust or communication-layer changes:

```sh
cargo fmt --manifest-path src-tauri/Cargo.toml --check
vp pack
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

When changing an Agent request or response contract, verify every affected boundary: frontend encoding, Rust forwarding, Node validation, and response parsing.

For UI changes, include screenshots or a short recording that shows the before and after states.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <subject>
```

Examples:

```text
feat(editor): add radial mask inversion
fix(export): preserve image dimensions
docs: update Linux build prerequisites
refactor(agent): separate request validation
```

Keep the subject imperative, lowercase, and free of a trailing period. Use a body when the motivation or tradeoffs are not obvious.

## Pull requests

1. Create a branch from the latest `main`.
2. Make one focused change and include the relevant tests or documentation.
3. Run the checks listed above.
4. Explain what changed, why it is needed, and how it was verified.
5. Link the related issue when one exists.
6. Include screenshots for visible UI changes.
7. Do not include unrelated formatting, generated files, or dependency churn.

Maintainers may ask for changes before a pull request is merged. Keep the branch up to date and resolve review conversations when they are addressed.

## License

By contributing to Rawer, you agree that your contributions are licensed under the repository's [Apache License 2.0](LICENSE).
