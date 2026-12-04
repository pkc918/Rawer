import { useRef, type MouseEvent } from "react";
import { FolderClosed, SlidersHorizontal, Sparkles } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { GithubIcon } from "@/components/icons/GithubIcon";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { EditorMode } from "@/features/editor/editor-state";
import { toggleWindowZoom } from "@/lib/native-window";
import { HistoryNavigation, type HistoryNavigationProps } from "./HistoryNavigation";
import { ThemeToggle } from "./ThemeToggle";

const repositoryUrl = "https://github.com/pkc918/Rawer";

export function Topbar({
  navigation,
  projectName,
  editorMode,
  onEditorModeChange,
}: {
  navigation?: HistoryNavigationProps;
  projectName?: string;
  editorMode?: EditorMode;
  onEditorModeChange?: (mode: EditorMode) => void;
}) {
  const { t } = useTranslation();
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
      aria-label={t("navigation.toolbar")}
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
            aria-label={t("navigation.currentProject")}
            className="pointer-events-none flex min-w-0 items-center gap-2 overflow-hidden"
          >
            <FolderClosed aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.8} />
            <span className="truncate text-sm font-medium">{projectName}</span>
          </div>
        )}
      </div>
      {editorMode && (
        <Tabs
          value={editorMode}
          onValueChange={(value) => {
            if (value === "manual" || value === "ai") onEditorModeChange?.(value);
          }}
          className="shrink-0"
        >
          <TabsList
            aria-label={t("navigation.editingMode")}
            className="rounded-full bg-foreground/5 group-data-[orientation=horizontal]/tabs:h-8"
          >
            <TabsTrigger
              id="editor-mode-manual"
              value="manual"
              aria-controls="editor-workspace"
              className="rounded-full px-4 text-xs"
            >
              <SlidersHorizontal aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
              {t("navigation.manualEdit")}
            </TabsTrigger>
            <TabsTrigger
              id="editor-mode-ai"
              value="ai"
              aria-controls="editor-workspace"
              className="rounded-full px-4 text-xs"
            >
              <Sparkles aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
              {t("navigation.aiEdit")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      <div className="flex shrink-0 items-center gap-1 pl-4">
        <ThemeToggle />
        <IconTooltip label="GitHub" side="bottom">
          <Button
            type="button"
            variant="toolbar"
            size="icon"
            aria-label="GitHub"
            className="size-7"
            onClick={() => {
              if (isTauri()) void openUrl(repositoryUrl);
              else window.open(repositoryUrl, "_blank", "noopener,noreferrer");
            }}
          >
            <GithubIcon aria-hidden="true" className="size-4" strokeWidth={1.8} />
          </Button>
        </IconTooltip>
      </div>
    </header>
  );
}
