import { uiMessage, useUiText } from "@/i18n/uiText";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Images } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProductLayout } from "@/components/layout/ProductLayout";
import { Card } from "@/components/ui/card";
import { EditorPage } from "@/components/editor/EditorPage";
import { ExportPhotoDialog } from "@/components/editor/ExportPhotoDialog";
import { EditorStartPage } from "@/components/editor/EditorStartPage";
import { useLocalEditor } from "@/features/editor/use-local-editor";
import { canExportPhoto, exportPhoto } from "@/features/editor/export-photo";
import type { ExportPreviewSource } from "@/features/editor/export-preview";
import type { PhotoExportOptions } from "@/features/editor/export-options";
import type { ProjectPhoto } from "@/features/projects/types";
import { hasAdjustments } from "@/features/editor/adjustments";
import {
  createEditorSession,
  editorProjectId,
  editorRoute,
  type EditorMode,
  type EditorSession,
} from "@/features/editor/editor-state";
import { HomePage } from "@/components/projects/HomePage";
import { ProjectPage } from "@/components/projects/ProjectPage";
import { ProjectNameDialog } from "@/components/projects/ProjectNameDialog";
import { DeleteProjectDialog } from "@/components/projects/DeleteProjectDialog";
import { withoutProject, type WorkspaceHistory } from "@/features/projects/workspace-navigation";
import { isPhotoFile, photoAccept, useProjects } from "@/features/projects/use-projects";

export function Workspace() {
  const translateUi = useUiText();
  const {
    projects,
    ready,
    storageError: libraryStorageError,
    importProgress,
    createProject,
    importPhotos,
    refreshProjects,
    renameProject,
    deleteProject,
    deletePhoto,
    editHistories,
    undoPhotoEdit,
    redoPhotoEdit,
    resetPhotoEdit,
    updatePhotoAdjustments,
    updatePhotoAgentParameters,
    initializePhoto,
    updatePhotoParameters,
  } = useProjects();
  const localEditor = useLocalEditor();
  const storageError = libraryStorageError || localEditor.storageError;
  const [exporting, setExporting] = useState(false);
  const [exportTarget, setExportTarget] = useState<ProjectPhoto>();
  const [exportPreview, setExportPreview] = useState<ExportPreviewSource>();
  const [editorMode, setEditorMode] = useState<EditorMode>("manual");
  const [history, setHistory] = useState<WorkspaceHistory>({
    entries: [null],
    index: 0,
  });
  const [recentId, setRecentId] = useState<string | undefined>(projects[0]?.id);
  const [editorSessions, setEditorSessions] = useState<Record<string, EditorSession>>({});
  const [photoSelections, setPhotoSelections] = useState<Record<string, string[]>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState<string | string[]>("");
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const importTarget = useRef<string | undefined>(undefined);
  const importSource = useRef<"project" | "local">("project");
  const selectedId = history.entries[history.index];
  const editorId = editorProjectId(selectedId);
  const isLocalEditor = selectedId === "editor-local";
  const isEditor = isLocalEditor || editorId !== undefined;
  const isEditorStart = selectedId === "editor";
  const editingProject = projects.find((project) => project.id === editorId);
  const editorSession = editorId ? editorSessions[editorId] : undefined;
  const editorPhotos = isLocalEditor
    ? localEditor.photos
    : (editingProject?.photos.filter((photo) => editorSession?.photoIds.includes(photo.id)) ?? []);
  const activePhotoId = isLocalEditor ? localEditor.activePhotoId : editorSession?.activePhotoId;
  const activePhoto = editorPhotos.find((photo) => photo.id === activePhotoId) ?? editorPhotos[0];
  const activeEditHistory = activePhoto
    ? (isLocalEditor ? localEditor.histories : editHistories)[activePhoto.id]
    : undefined;
  const progress = localEditor.progress ?? importProgress;
  const selectedProject = projects.find((project) => project.id === selectedId);
  const recentProject = projects.find((project) => project.id === recentId);
  const deleteTarget = projects.find((project) => project.id === deleteId);

  useEffect(() => {
    if (editorId) {
      setRecentId(editorId);
    }
  }, [editorId]);

  useEffect(() => {
    if (ready && !recentId) setRecentId(projects[0]?.id);
  }, [projects, ready, recentId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function navigate(id: string | null) {
    if (id && id !== "projects" && id !== "editor" && id !== "editor-local" && !editorProjectId(id))
      setRecentId(id);
    setHistory((current) =>
      current.entries[current.index] === id
        ? current
        : {
            entries: [...current.entries.slice(0, current.index + 1), id],
            index: current.index + 1,
          },
    );
  }

  function openEditor(projectId: string, photoIds?: string[], activePhotoId?: string) {
    const project = projects.find((item) => item.id === projectId);
    if (!project) return;
    const session = createEditorSession(project, photoIds, activePhotoId);
    if (!session) {
      navigate(projectId);
      return;
    }
    setEditorSessions((current) => ({ ...current, [projectId]: session }));
    setRecentId(projectId);
    navigate(editorRoute(projectId));
  }

  function resumeEditor(projectId: string) {
    const session = editorSessions[projectId];
    openEditor(projectId, session?.photoIds, session?.activePhotoId);
  }

  function requestImport(source: "project" | "local" = "project") {
    if (progress) {
      setNotice("正在导入照片，请稍候");
      return;
    }
    importSource.current = source;
    importTarget.current = selectedProject?.id ?? editingProject?.id;
    fileInput.current?.click();
  }

  async function confirmDelete(id: string) {
    if (!(await deleteProject(id))) return;
    setHistory((current) => withoutProject(current, id));
    if (recentId === id) setRecentId(projects.find((project) => project.id !== id)?.id);
    setEditorSessions((current) =>
      Object.fromEntries(Object.entries(current).filter(([projectId]) => projectId !== id)),
    );
    setPhotoSelections((current) =>
      Object.fromEntries(Object.entries(current).filter(([projectId]) => projectId !== id)),
    );
    setDeleteId(null);
    setNotice("项目已删除");
  }

  async function saveProjectName(id: string, name: string) {
    const result = await renameProject(id, name);
    setNotice(result.ok ? "项目已重命名" : (result.error ?? "项目重命名失败"));
  }

  async function receiveFiles(
    files: File[],
    target?: string,
    source: "project" | "local" = "project",
  ) {
    const accepted = files.filter(isPhotoFile).length;
    const skipped = files.length - accepted;
    try {
      const local = source === "local";
      const result = local
        ? await localEditor.importPhotos(files)
        : await importPhotos(files, target);
      if (local && result.imported) navigate("editor-local");
      else if ("projectId" in result && typeof result.projectId === "string")
        navigate(result.projectId);
      setNotice(
        accepted
          ? [
              local ? `已打开 ${result.imported} 张照片` : `已导入 ${result.imported} 张照片`,
              result.failed ? `${result.failed} 张${local ? "打开" : "导入"}失败` : "",
              skipped ? `忽略 ${skipped} 个不支持的文件` : "",
            ].filter(Boolean)
          : "请选择照片文件",
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "导入失败，请重试");
    }
  }

  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  }

  async function exportCurrentPhoto(options: PhotoExportOptions) {
    if (!exportTarget || exporting) return;
    setExporting(true);
    try {
      const path = await exportPhoto(exportTarget, options);
      setNotice(path ? `已导出至 ${path}` : "已生成导出图片");
      setExportTarget(undefined);
      setExportPreview(undefined);
    } finally {
      setExporting(false);
    }
  }

  if (!ready)
    return (
      <AppShell>
        <ProductLayout>
          <p role="status" className="m-auto p-8 text-xs text-muted-foreground">
            {translateUi("正在读取本地照片库…")}
          </p>
        </ProductLayout>
      </AppShell>
    );

  return (
    <AppShell
      projectName={isEditor ? editingProject?.name : undefined}
      editorMode={isEditor ? editorMode : undefined}
      onEditorModeChange={setEditorMode}
      navigation={{
        canGoBack: history.index > 0,
        canGoForward: history.index < history.entries.length - 1,
        onBack: () =>
          setHistory((current) => ({ ...current, index: Math.max(0, current.index - 1) })),
        onForward: () =>
          setHistory((current) => ({
            ...current,
            index: Math.min(current.entries.length - 1, current.index + 1),
          })),
      }}
      activeMenu={isEditor || isEditorStart ? "editor" : selectedId === null ? "home" : "projects"}
      onHome={() => navigate(null)}
      onProjects={() => navigate("projects")}
      onEdit={() => navigate("editor")}
    >
      <ProductLayout scrollable={!isEditor} viewKey={selectedId ?? "home"}>
        <div
          id={isEditor ? "editor-workspace" : undefined}
          role={isEditor ? "tabpanel" : undefined}
          aria-labelledby={isEditor ? `editor-mode-${editorMode}` : undefined}
          className={isEditor ? "flex h-full min-h-0 min-w-0 flex-col" : "min-w-0 flex-1"}
          onDragEnter={onDragEnter}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) event.preventDefault();
          }}
          onDragLeave={() => {
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setIsDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            dragDepth.current = 0;
            setIsDragging(false);
            if (event.dataTransfer.files.length)
              void receiveFiles(
                Array.from(event.dataTransfer.files),
                selectedProject?.id ?? editingProject?.id,
                isEditorStart || isLocalEditor ? "local" : "project",
              );
          }}
        >
          {isEditorStart ? (
            <EditorStartPage
              projects={projects}
              localPhotoCount={localEditor.photos.length}
              importing={Boolean(progress)}
              onUpload={() => requestImport("local")}
              onOpenProject={resumeEditor}
              onResumeLocal={() => navigate("editor-local")}
            />
          ) : isEditor ? (
            <EditorPage
              key={editorId ?? "local"}
              mode={editorMode}
              photos={editorPhotos}
              activePhotoId={activePhotoId}
              editorActions={
                activePhoto
                  ? {
                      canUndo: Boolean(activeEditHistory?.past.length),
                      canRedo: Boolean(activeEditHistory?.future.length),
                      canReset: hasAdjustments(activePhoto.adjustments),
                      canExport: canExportPhoto(activePhoto),
                      exporting,
                      onUndo: () => {
                        if (isLocalEditor) localEditor.applyEdit(activePhoto.id, { type: "undo" });
                        else if (editingProject) undoPhotoEdit(editingProject.id, activePhoto.id);
                      },
                      onRedo: () => {
                        if (isLocalEditor) localEditor.applyEdit(activePhoto.id, { type: "redo" });
                        else if (editingProject) redoPhotoEdit(editingProject.id, activePhoto.id);
                      },
                      onReset: () => {
                        if (isLocalEditor) localEditor.applyEdit(activePhoto.id, { type: "reset" });
                        else if (editingProject) resetPhotoEdit(editingProject.id, activePhoto.id);
                      },
                      onExport: (preview) => {
                        setExportPreview(preview);
                        setExportTarget(activePhoto);
                      },
                    }
                  : undefined
              }
              onSelect={(photoId) => {
                if (isLocalEditor) {
                  localEditor.selectPhoto(photoId);
                  return;
                }
                if (!editorId) return;
                setEditorSessions((current) => ({
                  ...current,
                  [editorId]: { ...current[editorId], activePhotoId: photoId },
                }));
              }}
              onBack={() => navigate("editor")}
              onInitializePhoto={(photoId, info) => {
                if (isLocalEditor) localEditor.initializePhoto(photoId, info);
                else if (editingProject) initializePhoto(editingProject.id, photoId, info);
              }}
              onParametersChange={(photoId, state) => {
                if (isLocalEditor) localEditor.applyEdit(photoId, { type: "parameters", state });
                else if (editingProject) updatePhotoParameters(editingProject.id, photoId, state);
              }}
              onAdjustmentsChange={(photoId, adjustments) => {
                if (isLocalEditor) localEditor.applyEdit(photoId, { type: "adjust", adjustments });
                else if (editingProject)
                  updatePhotoAdjustments(editingProject.id, photoId, adjustments);
              }}
              onAgentChanges={(photoId, changes, baseValues) => {
                if (isLocalEditor)
                  localEditor.applyEdit(photoId, { type: "agent", changes, baseValues });
                else if (editingProject)
                  updatePhotoAgentParameters(editingProject.id, photoId, changes, baseValues);
              }}
            />
          ) : selectedProject ? (
            <ProjectPage
              key={selectedProject.id}
              project={selectedProject}
              onImport={() => requestImport()}
              onRefresh={() => {
                void refreshProjects();
              }}
              onHome={() => navigate("projects")}
              onRename={(name) => saveProjectName(selectedProject.id, name)}
              onDelete={() => setDeleteId(selectedProject.id)}
              onDeletePhoto={(photoId) => {
                void deletePhoto(selectedProject.id, photoId).then((deleted) => {
                  if (deleted) setNotice("照片已删除");
                });
              }}
              selectedPhotoIds={photoSelections[selectedProject.id] ?? []}
              onSelectionChange={(ids) =>
                setPhotoSelections((current) => ({ ...current, [selectedProject.id]: ids }))
              }
              onEdit={(photoIds, activePhotoId) =>
                openEditor(selectedProject.id, photoIds, activePhotoId)
              }
            />
          ) : (
            <HomePage
              view={selectedId === "projects" ? "projects" : "home"}
              projects={projects}
              recentProject={recentProject}
              onOpenProject={navigate}
              onAllProjects={() => navigate("projects")}
              onContinueProject={resumeEditor}
              onImport={() => requestImport()}
              onCreateProject={() => setCreateOpen(true)}
              onRenameProject={saveProjectName}
              onDeleteProject={setDeleteId}
            />
          )}
        </div>
        {isDragging && (
          <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 border-2 border-dashed border-primary/25 bg-background/90 backdrop-blur-sm">
            <Images
              aria-hidden="true"
              className="size-10 text-muted-foreground"
              strokeWidth={1.3}
            />
            <p className="text-base font-medium">
              {isEditorStart || isLocalEditor
                ? translateUi("打开本地照片，直接进入编辑")
                : selectedProject || editingProject
                  ? translateUi("添加照片到「{{v1}}」", [(selectedProject ?? editingProject)?.name])
                  : translateUi("导入照片，创建新项目")}
            </p>
            <p className="text-xs text-muted-foreground">{translateUi("松开鼠标即可批量导入")}</p>
          </div>
        )}
      </ProductLayout>

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={photoAccept}
        hidden
        aria-label={translateUi("选择照片")}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) void receiveFiles(files, importTarget.current, importSource.current);
          event.target.value = "";
        }}
      />

      {exportTarget && (
        <ExportPhotoDialog
          photo={exportTarget}
          exportPreview={exportPreview}
          exporting={exporting}
          onClose={() => {
            setExportTarget(undefined);
            setExportPreview(undefined);
          }}
          onExport={exportCurrentPhoto}
        />
      )}
      {createOpen && (
        <ProjectNameDialog
          open
          onOpenChange={setCreateOpen}
          onSave={(name) => {
            void createProject(name)
              .then((id) => navigate(id))
              .catch((error) => {
                setNotice(error instanceof Error ? error.message : "无法创建项目文件夹");
              });
          }}
        />
      )}
      {deleteTarget && (
        <DeleteProjectDialog
          project={deleteTarget}
          onCancel={() => setDeleteId(null)}
          onConfirm={() => confirmDelete(deleteTarget.id)}
        />
      )}
      {(notice || storageError || progress) && (
        <Card
          role={storageError ? "alert" : "status"}
          className="fixed right-4 bottom-4 z-40 rounded-xl px-4 py-3 text-xs shadow-sm"
        >
          {(storageError && uiMessage(storageError)) ||
            (progress
              ? translateUi(
                  localEditor.progress
                    ? "正在打开并解析照片 {{v1}}/{{v2}}…"
                    : "正在导入并解析照片 {{v1}}/{{v2}}…",
                  [progress.completed, progress.total],
                )
              : Array.isArray(notice)
                ? notice.map(uiMessage).join(" · ")
                : uiMessage(notice))}
        </Card>
      )}
    </AppShell>
  );
}
