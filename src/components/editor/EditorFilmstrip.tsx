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
  panelOpen,
  className,
}: {
  photos: ProjectPhoto[];
  activePhotoId: string;
  onSelect: (photoId: string) => void;
  panelOpen: boolean;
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
    <div
      className={cn(
        "absolute bottom-0 left-0 z-20 h-(--editor-filmstrip-size) min-w-0 p-1 motion-safe:transition-[right] motion-safe:duration-250 motion-safe:ease-in-out",
        panelOpen ? "right-[calc(var(--editor-panel-size)+0.5rem)]" : "right-0",
      )}
    >
      <section
        aria-label="编辑照片列表"
        className={cn("island relative z-10 h-full min-w-0 overflow-hidden", className)}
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
                  "group/thumbnail relative aspect-4/3 h-[calc(var(--editor-filmstrip-size)-1.25rem)] w-auto shrink-0 overflow-hidden rounded-lg p-1 hover:bg-muted/60 dark:hover:bg-muted/60",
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
