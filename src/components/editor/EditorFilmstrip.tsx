import { useUiText } from "@/i18n/uiText";
import { i18n } from "@/i18n";
import { orientedAspect } from "@/features/editor/geometry";
import { resolveCrop } from "@/features/editor/crop";
import { hasActiveOptics } from "@/features/editor/optics";
import { useEffect, useId, useRef } from "react";
import { FileImage, PanelBottomClose, PanelBottomOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import type { ProjectPhoto } from "@/features/projects/types";
import { cn } from "@/lib/utils";
import { defaultAdjustments, previewFilter } from "@/features/editor/editor-state";
import { EditorToolbar, type EditorToolbarProps } from "@/components/editor/EditorToolbar";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";
import { ThumbnailPreview } from "@/components/editor/ThumbnailPreview";
import { useThumbnailFrames } from "@/features/editor/use-thumbnail-frames";
import { useBitmapPreview } from "@/features/editor/use-bitmap-preview";
import { hasEffects } from "@/features/editor/bitmap-effects";
import { hasCurves } from "@/features/editor/curves";

function photoKey(photo: ProjectPhoto) {
  return `${photo.id}:${photo.assetId ?? photo.previewUrl ?? ""}`;
}
function thumbnailAspect(photo: ProjectPhoto) {
  const { width, height, orientation } = photo.metadata ?? {};
  if (!width || !height || width <= 0 || height <= 0 || !Number.isFinite(width / height))
    return 4 / 3;
  const crop = resolveCrop(photo.adjustments?.crop);
  return (
    (orientedAspect(
      photo.adjustments?.geometry,
      orientation && orientation >= 5 && orientation <= 8 ? height / width : width / height,
    ) *
      crop.width) /
    crop.height
  );
}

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
  const translateUi = useUiText();
  const photosId = useId();
  const active = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const activePhoto = photos.find((photo) => photo.id === activePhotoId);
  const developed = useThumbnailFrames(
    activePhoto ? photoKey(activePhoto) : activePhotoId,
    activeFrame,
  );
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
        aria-label={translateUi("编辑照片列表")}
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
          <div className="flex w-max min-w-full gap-2 p-1.5">
            {photos.map((photo) => {
              const thumbnailFrame = developed.get(photoKey(photo));
              return (
                <Button
                  key={photo.id}
                  ref={photo.id === activePhotoId ? active : undefined}
                  variant="ghost"
                  onClick={() => onSelect(photo.id)}
                  aria-label={translateUi("编辑照片：{{v1}}", [photo.name])}
                  aria-pressed={photo.id === activePhotoId}
                  style={{ aspectRatio: thumbnailAspect(photo) }}
                  className={cn(
                    "group/thumbnail relative h-[calc(var(--editor-filmstrip-size)-4.25rem)] w-auto shrink-0 overflow-hidden rounded-lg bg-transparent p-0 hover:bg-transparent dark:hover:bg-transparent",
                    !(photo.thumbnailUrl ?? photo.previewUrl) && !thumbnailFrame && "bg-muted/40",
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
                    className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 text-3xl font-semibold tracking-tight text-white opacity-0 transition-opacity group-hover/thumbnail:opacity-100 group-focus-visible/thumbnail:opacity-100 motion-reduce:transition-none"
                  >
                    {photo.name.includes(".")
                      ? photo.name.split(".").pop()?.toUpperCase() || translateUi("图片")
                      : translateUi("图片")}
                  </span>
                </Button>
              );
            })}
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
        <div
          role="toolbar"
          aria-label={translateUi("底栏工具栏")}
          aria-orientation="horizontal"
          className={cn(
            "flex h-12 shrink-0 items-center justify-between gap-3 border-t px-3",
            filmstripOpen ? "border-foreground/10" : "border-transparent",
          )}
        >
          <output
            aria-label={translateUi("当前图片缩放比例")}
            aria-live="off"
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {new Intl.NumberFormat(i18n.resolvedLanguage, {
              style: "percent",
              maximumFractionDigits: 1,
            }).format(zoom)}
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
              aria-label={filmstripOpen ? translateUi("收起底栏") : translateUi("展开底栏")}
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
    <ThumbnailPreview
      crop={values?.crop}
      geometry={values?.geometry}
      frame={frame ?? bitmapFrame}
      src={photo.thumbnailUrl ?? photo.previewUrl}
      filter={
        frame || bitmapFrame || photo.isRaw
          ? undefined
          : previewFilter(photo.adjustments ?? defaultAdjustments)
      }
    />
  );
}
