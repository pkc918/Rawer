import { useEffect, useId, useMemo, useState } from "react";
import { FolderOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayout } from "@/components/layout/PageLayout";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import { useRawPreview } from "@/features/editor/use-raw-preview";
import { AdjustmentsPanel } from "@/components/editor/AdjustmentsPanel";
import { AiColorWorkspace } from "@/components/editor/AiColorWorkspace";
import { EditorCanvas } from "@/components/editor/EditorCanvas";
import { EditorFilmstrip } from "@/components/editor/EditorFilmstrip";
import type { EditorToolbarProps } from "@/components/editor/EditorToolbar";
import { defaultAdjustments, type EditorMode } from "@/features/editor/editor-state";
import { resolveAdjustments } from "@/features/editor/adjustments";

export function EditorPage({
  mode = "manual",
  photos,
  activePhotoId,
  editorActions,
  onSelect,
  onBack,
  onAdjustmentsChange,
}: {
  mode?: EditorMode;
  photos: ProjectPhoto[];
  activePhotoId?: string;
  editorActions?: EditorToolbarProps;
  onSelect: (photoId: string) => void;
  onBack: () => void;
  onAdjustmentsChange: (photoId: string, adjustments: PhotoAdjustments) => void;
}) {
  const [panelOpen, setPanelOpen] = useState(true);
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  const [filmstrip, setFilmstrip] = useState({ mode, open: mode === "manual" });
  const [zoom, setZoom] = useState(1);
  const [original, setOriginal] = useState(false);
  const showPanel = mode === "manual" && panelOpen;
  const showAiPanel = mode === "ai" && aiPanelOpen;
  const sidebarOpen = showPanel || showAiPanel;
  const panelId = useId();
  const aiPanelId = useId();
  // Reset each mode's default without remounting the animated filmstrip.
  if (filmstrip.mode !== mode) setFilmstrip({ mode, open: mode === "manual" });
  const selected = photos.find((photo) => photo.id === activePhotoId) ?? photos[0];
  const active = useMemo(
    () =>
      selected && {
        ...selected,
        adjustments: resolveAdjustments(selected.adjustments),
      },
    [selected],
  );
  const rawPreview = useRawPreview(active, original);
  const displayed = rawPreview.photo ?? active;
  const editingEnabled = active?.isRaw ? rawPreview.ready : Boolean(active?.previewUrl);
  const actions = editorActions && {
    ...editorActions,
    canExport: active?.isRaw ? rawPreview.ready && !rawPreview.busy : editorActions.canExport,
  };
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

  if (!active)
    return (
      <PageLayout>
        <div className="flex min-h-80 flex-col items-center justify-center gap-4 text-muted-foreground">
          <FolderOpen aria-hidden="true" className="size-9" strokeWidth={1.2} />
          <p className="text-sm">没有可编辑的照片，请重新选择照片来源</p>
          <Button variant="outline" className="rounded-[10px] text-xs" onClick={onBack}>
            返回编辑首页
          </Button>
        </div>
      </PageLayout>
    );

  return (
    <div
      aria-label="照片编辑器"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden [--editor-filmstrip-size:11.5rem] [--editor-panel-size:20rem] lg:[--editor-filmstrip-size:12.5rem] lg:[--editor-panel-size:22rem]"
    >
      <div className="relative isolate flex min-h-0 min-w-0 flex-1 overflow-hidden bg-editor-canvas">
        <EditorCanvas
          key={active.id}
          photo={displayed}
          frame={rawPreview.frame}
          adjustments={active.adjustments ?? defaultAdjustments}
          original={original}
          onZoomChange={setZoom}
        />
        <EditorFilmstrip
          open={filmstrip.open}
          onOpenChange={(open) => setFilmstrip({ mode, open })}
          photos={photos.map((photo) => (photo.id === active.id ? displayed : photo))}
          activeFrame={rawPreview.frame}
          activePhotoId={active.id}
          onSelect={onSelect}
          panelOpen={sidebarOpen}
          zoom={zoom}
          editorActions={actions}
        />
        <AdjustmentsPanel
          id={panelId}
          open={showPanel}
          photo={displayed}
          frame={rawPreview.frame}
          original={original}
          onToggleOriginal={() => setOriginal((show) => !show)}
          editorActions={actions}
          editingEnabled={editingEnabled}
          onAdjustmentsChange={(patch) => {
            setOriginal(false);
            onAdjustmentsChange(active.id, {
              ...(active.adjustments ?? defaultAdjustments),
              ...patch,
              ...(active.isRaw ? { engineVersion: 1 } : {}),
            });
          }}
        />
        <AiColorWorkspace
          id={aiPanelId}
          open={mode === "ai"}
          sidebarOpen={showAiPanel}
          filmstripOpen={filmstrip.open}
          photo={active}
        />
        {(rawPreview.error || (active.isRaw && !rawPreview.enabled)) && (
          <div className="pointer-events-none absolute top-4 left-4 z-20 max-w-sm rounded-xl bg-background/90 px-3 py-2 text-xs text-muted-foreground shadow-sm backdrop-blur-xl">
            <p role={rawPreview.error ? "alert" : "status"}>
              {rawPreview.error ?? "请在桌面版中打开 RAW 照片进行调色"}
            </p>
          </div>
        )}
        <div className="absolute top-4 right-4 z-30">
          <Button
            variant="toolbar"
            size="icon"
            aria-label={sidebarOpen ? "收起侧栏" : "展开侧栏"}
            aria-expanded={sidebarOpen}
            aria-controls={mode === "manual" ? panelId : aiPanelId}
            onClick={() => {
              if (mode === "manual") setPanelOpen((open) => !open);
              else setAiPanelOpen((open) => !open);
            }}
            className="size-9 bg-background/60 shadow-xs backdrop-blur-xl"
          >
            {sidebarOpen ? (
              <PanelRightClose aria-hidden="true" className="size-4.5" strokeWidth={2} />
            ) : (
              <PanelRightOpen aria-hidden="true" className="size-4.5" strokeWidth={2} />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
