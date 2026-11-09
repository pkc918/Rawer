import { hasActiveOptics } from "@/features/editor/optics";
import { useEffect, useId, useRef, useLayoutEffect } from "react";
import { FileImage, PanelBottomClose, PanelBottomOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import type { ProjectPhoto } from "@/features/projects/types";
import { cn } from "@/lib/utils";
import { defaultAdjustments, previewFilter } from "@/features/editor/editor-state";
import { EditorToolbar, type EditorToolbarProps } from "@/components/editor/EditorToolbar";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";
import { PreviewImage } from "@/components/editor/PreviewImage";
import { useBitmapPreview } from "@/features/editor/use-bitmap-preview";
import { hasEffects } from "@/features/editor/bitmap-effects";
import { hasCurves } from "@/features/editor/curves";

const zoomFormatter = new Intl.NumberFormat("zh-CN", {
  style: "percent",
  maximumFractionDigits: 1,
});

export function EditorFilmstrip({
  photos,
  activeFrame,
  activePhotoId,
  onSelect,
  panelOpen,
  zoom,
  editorActions,
  open: filmstripOpen,
  onOpenChange,
  className,
}: {
  photos: ProjectPhoto[];
  activeFrame?: RawPreviewFrame;
  activePhotoId: string;
  onSelect: (photoId: string) => void;
  panelOpen: boolean;
  zoom: number;
  editorActions?: EditorToolbarProps;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
}) {
  const photosId = useId();
  const active = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const developed = useRef(new Map<string, RawPreviewFrame>());
  useLayoutEffect(() => {
    if (!activeFrame) return;
    const scale = Math.min(1, 320 / Math.max(activeFrame.canvas.width, activeFrame.canvas.height));
    const canvas = developed.current.get(activePhotoId)?.canvas ?? document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(activeFrame.canvas.width * scale));
    canvas.height = Math.max(1, Math.round(activeFrame.canvas.height * scale));
    canvas.getContext("2d")?.drawImage(activeFrame.canvas, 0, 0, canvas.width, canvas.height);
    developed.current.delete(activePhotoId);
    developed.current.set(activePhotoId, { canvas, revision: activeFrame.revision });
    while (developed.current.size > 64)
      developed.current.delete(developed.current.keys().next().value!);
  }, [activeFrame, activePhotoId]);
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
        "absolute bottom-0 left-0 z-20 min-w-0 p-1 motion-safe:transition-[right,height] motion-safe:duration-300 motion-safe:ease-in-out",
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
          <div className="flex w-max min-w-full gap-3 p-1.5">
            {photos.map((photo) => {
              const thumbnailFrame =
                photo.id === activePhotoId && activeFrame
                  ? activeFrame
                  : developed.current.get(photo.id);
              return (
                <Button
                  key={photo.id}
                  ref={photo.id === activePhotoId ? active : undefined}
                  variant="ghost"
                  onClick={() => onSelect(photo.id)}
                  aria-label={`编辑照片：${photo.name}`}
                  aria-pressed={photo.id === activePhotoId}
                  className={cn(
                    "group/thumbnail relative h-[calc(var(--editor-filmstrip-size)-4.25rem)] w-auto shrink-0 overflow-hidden rounded-lg bg-transparent p-0 hover:bg-transparent dark:hover:bg-transparent",
                    !(photo.thumbnailUrl ?? photo.previewUrl) &&
                      !thumbnailFrame &&
                      "aspect-4/3 bg-muted/40",
                    photo.id === activePhotoId &&
                      "ring-2 ring-foreground/70 ring-offset-2 ring-offset-background",
                  )}
                >
                  {(photo.thumbnailUrl ?? photo.previewUrl) || thumbnailFrame ? (
                    <FilmstripImage photo={photo} frame={thumbnailFrame} />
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
              );
            })}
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
            {editorActions && (
              <>
                <div className="flex h-10 min-w-0 items-center overflow-x-auto overflow-y-hidden overscroll-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <EditorToolbar {...editorActions} />
                </div>
                <span aria-hidden="true" className="toolbar-divider mx-1" />
              </>
            )}
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={filmstripOpen ? "收起底栏" : "展开底栏"}
              aria-expanded={filmstripOpen}
              aria-controls={photosId}
              onClick={() => onOpenChange(!filmstripOpen)}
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

function FilmstripImage({ photo, frame }: { photo: ProjectPhoto; frame?: RawPreviewFrame }) {
  const values = photo.adjustments;
  const needsProcessing = Boolean(
    values?.highlights ||
    values?.shadows ||
    values?.whites ||
    values?.blacks ||
    values?.temperature ||
    values?.tint ||
    values?.vibrance ||
    values?.saturation ||
    hasEffects(values) ||
    hasCurves(values?.curves) ||
    hasActiveOptics(values?.optics),
  );
  const bitmapFrame = useBitmapPreview(!frame && needsProcessing ? photo : undefined, false, 320);
  return (
    <PreviewImage
      frame={frame ?? bitmapFrame}
      src={photo.thumbnailUrl ?? photo.previewUrl}
      maxDimension={320}
      loading="lazy"
      alt=""
      className="block h-full w-auto max-w-none rounded-lg object-contain"
      style={{
        filter:
          frame || bitmapFrame || photo.isRaw
            ? undefined
            : previewFilter(photo.adjustments ?? defaultAdjustments),
      }}
    />
  );
}
