import { useRef, type MouseEvent } from "react";
import { GithubIcon } from "@/components/icons/GithubIcon";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { toggleWindowZoom } from "@/lib/native-window";
import { HistoryNavigation, type HistoryNavigationProps } from "./HistoryNavigation";
import { ThemeToggle } from "./ThemeToggle";

export function Topbar({ navigation }: { navigation?: HistoryNavigationProps }) {
  const zoomPointer = useRef<{ x: number; y: number } | null>(null);

  function onMouseDown(event: MouseEvent<HTMLElement>) {
    if (event.button !== 0 || event.detail !== 2 || event.target !== event.currentTarget) return;
    // Stop Tauri's default zoom handler while keeping ordinary drag-region behavior.
    event.stopPropagation();
    event.preventDefault();
    zoomPointer.current = { x: event.clientX, y: event.clientY };
  }

  function onMouseUp(event: MouseEvent<HTMLElement>) {
    const start = zoomPointer.current;
    zoomPointer.current = null;
    if (!start || event.button !== 0 || event.detail !== 2) return;
    event.stopPropagation();
    if (
      event.target === event.currentTarget &&
      event.clientX === start.x &&
      event.clientY === start.y
    ) {
      void toggleWindowZoom().catch((error: unknown) => {
        console.error("Failed to resize window:", error);
      });
    }
  }

  return (
    <header
      aria-label="窗口工具栏"
      data-tauri-drag-region
      onMouseDown={onMouseDown}
      onMouseUp={onMouseUp}
      className="flex h-11 shrink-0 items-center justify-between pr-2 pl-24 select-none"
    >
      <HistoryNavigation {...navigation} />
      <div className="flex shrink-0 items-center gap-1">
        <ThemeToggle />
        <IconTooltip label="GitHub" side="bottom">
          <Button
            type="button"
            variant="toolbar"
            size="icon"
            aria-label="GitHub"
            className="size-7"
          >
            <GithubIcon aria-hidden="true" className="size-4" strokeWidth={1.8} />
          </Button>
        </IconTooltip>
      </div>
    </header>
  );
}
