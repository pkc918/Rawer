import { useEffect, useMemo, useState } from "react";
import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayout } from "@/components/layout/PageLayout";
import type { PhotoAdjustments, Project } from "@/features/projects/types";
import { AdjustmentsPanel } from "./components/AdjustmentsPanel";
import { EditorCanvas } from "./components/EditorCanvas";
import { EditorFilmstrip } from "./components/EditorFilmstrip";
import { defaultAdjustments, type EditorSession } from "./editor-state";

export function EditorPage({
  project,
  session,
  onSelect,
  onAdjust,
  onBack,
  onChooseProject,
}: {
  project?: Project;
  session?: EditorSession;
  onSelect: (photoId: string) => void;
  onAdjust: (photoId: string, adjustments: PhotoAdjustments) => void;
  onBack: () => void;
  onChooseProject: () => void;
}) {
  const [original, setOriginal] = useState(false);
  const [dimensions, setDimensions] = useState<Record<string, { width: number; height: number }>>(
    {},
  );
  const photos = useMemo(() => {
    const ids = new Set(session?.photoIds);
    return project?.photos.filter((photo) => ids.has(photo.id)) ?? [];
  }, [project?.photos, session?.photoIds]);
  const active = photos.find((photo) => photo.id === session?.activePhotoId) ?? photos[0];
  const index = photos.findIndex((photo) => photo.id === active?.id);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, [contenteditable="true"], [role="slider"]')
      )
        return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const next = photos[index + (event.key === "ArrowLeft" ? -1 : 1)];
      if (next) {
        event.preventDefault();
        onSelect(next.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [photos, index, onSelect]);

  if (!project || !active)
    return (
      <PageLayout>
        <div className="flex min-h-80 flex-col items-center justify-center gap-4 text-muted-foreground">
          <FolderOpen aria-hidden="true" className="size-9" strokeWidth={1.2} />
          <p className="text-sm">
            {project ? "这个项目还没有可编辑的照片" : "选择一个项目，开始编辑照片"}
          </p>
          <Button
            variant="outline"
            className="rounded-[10px] text-xs"
            onClick={project ? onBack : onChooseProject}
          >
            {project ? "返回项目" : "浏览项目"}
          </Button>
        </div>
      </PageLayout>
    );

  return (
    <div aria-label="照片编辑器" className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-editor-canvas">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
          <EditorCanvas
            key={active.id}
            photo={active}
            adjustments={active.adjustments ?? defaultAdjustments}
            original={original}
            onDimensions={(size) => setDimensions((current) => ({ ...current, [active.id]: size }))}
          />
          <EditorFilmstrip photos={photos} activePhotoId={active.id} onSelect={onSelect} />
        </div>
        <AdjustmentsPanel
          photo={active}
          dimensions={dimensions[active.id]}
          onChange={(adjustments) => onAdjust(active.id, adjustments)}
          original={original}
          onToggleOriginal={() => setOriginal(!original)}
        />
      </div>
    </div>
  );
}
