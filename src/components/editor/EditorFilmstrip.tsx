import { useEffect, useRef } from "react";
import { FileImage } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import type { ProjectPhoto } from "@/features/projects/types";
import { cn } from "@/lib/utils";
import { defaultAdjustments, previewFilter } from "@/features/editor/editor-state";

export function EditorFilmstrip({
  photos,
  activePhotoId,
  onSelect,
  className,
}: {
  photos: ProjectPhoto[];
  activePhotoId: string;
  onSelect: (photoId: string) => void;
  className?: string;
}) {
  const active = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const revealActive = () =>
      active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    revealActive();
    const observer = new ResizeObserver(revealActive);
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [activePhotoId]);
  return (
    <div className="min-w-0 shrink-0 bg-editor-canvas">
      <section
        aria-label="编辑照片列表"
        className={cn(
          "h-(--editor-filmstrip-size) min-w-0 overflow-hidden rounded-tl-2xl bg-background",
          className,
        )}
      >
        <ScrollArea
          viewportRef={viewport}
          className="h-full w-full [&_[data-slot=scroll-area-viewport]>div]:!block"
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
                  "group/thumbnail relative aspect-4/3 h-[calc(var(--editor-filmstrip-size)-0.75rem)] w-auto shrink-0 overflow-hidden rounded-lg p-1 hover:bg-muted/60 dark:hover:bg-muted/60",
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
      </section>
    </div>
  );
}
