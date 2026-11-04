import { useEffect, useId, useRef, useState } from "react";
import { FileImage, PanelBottomClose, PanelBottomOpen } from "lucide-react";
import { BeforeAfterIcon } from "@/components/icons/BeforeAfterIcon";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import type { ProjectPhoto } from "@/features/projects/types";
import { cn } from "@/lib/utils";
import { defaultAdjustments, previewFilter } from "@/features/editor/editor-state";
import { EditorToolbar, type EditorToolbarProps } from "@/components/editor/EditorToolbar";

const zoomFormatter = new Intl.NumberFormat("zh-CN", {
  style: "percent",
  maximumFractionDigits: 1,
});

export function EditorFilmstrip({
  photos,
  activePhotoId,
  onSelect,
  panelOpen,
  zoom,
  original,
  onToggleOriginal,
  editorActions,
  className,
}: {
  photos: ProjectPhoto[];
  activePhotoId: string;
  onSelect: (photoId: string) => void;
  panelOpen: boolean;
  zoom: number;
  original: boolean;
  onToggleOriginal: () => void;
  editorActions?: EditorToolbarProps;
  className?: string;
}) {
  const [filmstripOpen, setFilmstripOpen] = useState(true);
  const photosId = useId();
  const activePhoto = photos.find((photo) => photo.id === activePhotoId);
  const active = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filmstripOpen) return;
    const revealActive = () =>
      active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    revealActive();
    const observer = new ResizeObserver(revealActive);
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [activePhotoId, filmstripOpen]);
  return (
    <div
      className={cn(
        "absolute bottom-0 left-0 z-20 min-w-0 p-1 motion-safe:transition-[right,height] motion-safe:duration-250 motion-safe:ease-in-out",
        filmstripOpen ? "h-(--editor-filmstrip-size)" : "h-14",
        panelOpen ? "right-[calc(var(--editor-panel-size)+0.5rem)]" : "right-0",
      )}
    >
      <section
        aria-label="编辑照片列表"
        className={cn(
          "island relative z-10 flex h-full min-w-0 flex-col overflow-hidden",
          className,
        )}
      >
        <ScrollArea
          id={photosId}
          viewportRef={viewport}
          aria-hidden={!filmstripOpen}
          inert={!filmstripOpen}
          className="min-h-0 w-full flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block"
        >
          <div className="flex w-max min-w-full gap-1 p-1.5">
            {photos.map((photo) => (
              <Button
                key={photo.id}
                ref={photo.id === activePhotoId ? active : undefined}
                variant="ghost"
                onClick={() => onSelect(photo.id)}
                aria-label={`编辑照片：${photo.name}`}
                aria-pressed={photo.id === activePhotoId}
                className={cn(
                  "group/thumbnail relative aspect-4/3 h-[calc(var(--editor-filmstrip-size)-4.25rem)] w-auto shrink-0 overflow-hidden rounded-lg p-1 hover:bg-muted/60 dark:hover:bg-muted/60",
                  photo.id === activePhotoId
                    ? "bg-muted shadow-[0_0_12px_rgb(0_0_0/0.08)] dark:shadow-[0_0_12px_rgb(255_255_255/0.05)]"
                    : "bg-muted/20",
                )}
              >
                {photo.previewUrl ? (
                  <img
                    src={photo.previewUrl}
                    loading="lazy"
                    alt=""
                    className="size-full rounded object-contain"
                    style={{ filter: previewFilter(photo.adjustments ?? defaultAdjustments) }}
                  />
                ) : (
                  <FileImage aria-hidden="true" className="size-6 text-muted-foreground" />
                )}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 text-5xl font-semibold tracking-tight text-white opacity-0 transition-opacity group-hover/thumbnail:opacity-100 group-focus-visible/thumbnail:opacity-100 motion-reduce:transition-none"
                >
                  {photo.name.includes(".")
                    ? photo.name.split(".").pop()?.toUpperCase() || "IMAGE"
                    : "IMAGE"}
                </span>
              </Button>
            ))}
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
        <div
          role="toolbar"
          aria-label="底栏工具栏"
          aria-orientation="horizontal"
          className={cn(
            "flex h-12 shrink-0 items-center justify-between gap-3 border-t px-3",
            filmstripOpen ? "border-foreground/10" : "border-transparent",
          )}
        >
          <output
            aria-label="当前图片缩放比例"
            aria-live="off"
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {zoomFormatter.format(zoom)}
          </output>
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-10 min-w-0 items-center gap-2 overflow-x-auto overflow-y-hidden overscroll-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {editorActions && <EditorToolbar {...editorActions} />}
              <IconTooltip label={original ? "查看调整效果" : "查看原图"}>
                <Button
                  type="button"
                  variant="toolbar"
                  size="icon"
                  aria-label="原图对比"
                  aria-pressed={original}
                  data-state={original ? "open" : "closed"}
                  disabled={!activePhoto?.previewUrl}
                  onClick={onToggleOriginal}
                  className="size-9"
                >
                  <BeforeAfterIcon aria-hidden="true" className="size-4.5" strokeWidth={2} />
                </Button>
              </IconTooltip>
            </div>
            <span aria-hidden="true" className="toolbar-divider mx-1" />
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={filmstripOpen ? "收起底栏" : "展开底栏"}
              aria-expanded={filmstripOpen}
              aria-controls={photosId}
              onClick={() => setFilmstripOpen((open) => !open)}
              className="size-9"
            >
              {filmstripOpen ? (
                <PanelBottomClose aria-hidden="true" className="size-4.5" strokeWidth={2} />
              ) : (
                <PanelBottomOpen aria-hidden="true" className="size-4.5" strokeWidth={2} />
              )}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
