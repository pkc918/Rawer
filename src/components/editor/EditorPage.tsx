import { useEffect, useId, useMemo, useState } from "react";
import { FolderOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayout } from "@/components/layout/PageLayout";
import { cn } from "@/lib/utils";
import type { Project } from "@/features/projects/types";
import { AdjustmentsPanel } from "@/components/editor/AdjustmentsPanel";
import { EditorCanvas } from "@/components/editor/EditorCanvas";
import { EditorFilmstrip } from "@/components/editor/EditorFilmstrip";
import { defaultAdjustments, type EditorSession } from "@/features/editor/editor-state";

export function EditorPage({
  project,
  session,
  onSelect,
  onBack,
  onChooseProject,
}: {
  project?: Project;
  session?: EditorSession;
  onSelect: (photoId: string) => void;
  onBack: () => void;
  onChooseProject: () => void;
}) {
  const [panelOpen, setPanelOpen] = useState(true);
  const panelId = useId();
  const photos = useMemo(() => {
    const ids = new Set(session?.photoIds);
    return project?.photos.filter((photo) => ids.has(photo.id)) ?? [];
  }, [project?.photos, session?.photoIds]);
  const active = photos.find((photo) => photo.id === session?.activePhotoId) ?? photos[0];
  const index = photos.findIndex((photo) => photo.id === active?.id);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          'input, textarea, [contenteditable="true"], [role="slider"], [role="tablist"]',
        )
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
    <div
      aria-label="照片编辑器"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden [--editor-filmstrip-size:13.5rem] [--editor-panel-size:20rem] lg:[--editor-filmstrip-size:15rem] lg:[--editor-panel-size:22rem]"
    >
      <div className="relative isolate flex min-h-0 min-w-0 flex-1 overflow-hidden bg-editor-canvas">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
          <EditorCanvas
            key={active.id}
            className={cn(panelOpen && "rounded-br-2xl")}
            photo={active}
            adjustments={active.adjustments ?? defaultAdjustments}
          />
          <EditorFilmstrip
            photos={photos}
            activePhotoId={active.id}
            onSelect={onSelect}
            className={cn(!panelOpen && "rounded-tr-2xl")}
          />
        </div>
        <div
          aria-hidden="true"
          className={cn(
            "shrink-0 motion-safe:transition-[width] motion-safe:duration-250 motion-safe:ease-in-out",
            panelOpen ? "w-(--editor-panel-size)" : "w-0",
          )}
        />
        <AdjustmentsPanel id={panelId} open={panelOpen} />
        <Button
          variant="toolbar"
          size="icon"
          aria-label={panelOpen ? "收起侧栏" : "展开侧栏"}
          aria-expanded={panelOpen}
          aria-controls={panelId}
          title={panelOpen ? "收起侧栏" : "展开侧栏"}
          onClick={() => setPanelOpen((open) => !open)}
          className="absolute top-3 right-3 z-30 size-9 bg-background/90 shadow-xs"
        >
          {panelOpen ? (
            <PanelRightClose aria-hidden="true" className="size-4.5" strokeWidth={2} />
          ) : (
            <PanelRightOpen aria-hidden="true" className="size-4.5" strokeWidth={2} />
          )}
        </Button>
      </div>
    </div>
  );
}
