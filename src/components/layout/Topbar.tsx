import { ThemeToggle } from "./ThemeToggle";

export function Topbar() {
  return (
    <header
      aria-label="窗口工具栏"
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-end pr-2 pl-24 select-none"
    >
      <ThemeToggle />
    </header>
  );
}
