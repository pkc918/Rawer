import { GithubIcon } from "@/components/icons/GithubIcon";
import { Button } from "@/components/ui/button";
import { HistoryNavigation } from "./HistoryNavigation";
import { ThemeToggle } from "./ThemeToggle";

export function Topbar() {
  return (
    <header
      aria-label="窗口工具栏"
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between pr-2 pl-24 select-none"
    >
      <HistoryNavigation />
      <div className="flex shrink-0 items-center gap-1">
        <ThemeToggle />
        <Button type="button" variant="toolbar" size="icon" aria-label="GitHub" className="size-7">
          <GithubIcon aria-hidden="true" className="size-4" strokeWidth={1.8} />
        </Button>
      </div>
    </header>
  );
}
