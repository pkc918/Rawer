import { useRef, type MouseEvent } from "react";
import { FolderClosed } from "lucide-react";
import { GithubIcon } from "@/components/icons/GithubIcon";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { toggleWindowZoom } from "@/lib/native-window";
import { HistoryNavigation, type HistoryNavigationProps } from "./HistoryNavigation";
import { ThemeToggle } from "./ThemeToggle";

export function Topbar({
  navigation,
  projectName,
}: {
  navigation?: HistoryNavigationProps;
  projectName?: string;
}) {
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
      className="relative flex h-11 shrink-0 items-center justify-between pr-2 pl-24 select-none"
    >
      <div className="pointer-events-none flex min-w-0 flex-1 items-center gap-4 pr-4">
        <div className="pointer-events-auto shrink-0">
          <HistoryNavigation {...navigation} />
        </div>
        {projectName && (
          <div
            aria-label="当前编辑项目"
            className="pointer-events-none flex min-w-0 items-center gap-2 overflow-hidden"
          >
            <FolderClosed aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.8} />
            <span className="truncate text-sm font-medium">{projectName}</span>
          </div>
        )}
      </div>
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
