import { useEffect, useRef, useState, type DragEvent } from "react";
import { Images } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProductLayout } from "@/components/layout/ProductLayout";
import { Card } from "@/components/ui/card";
import { EditorPage } from "@/components/editor/EditorPage";
import { exportPhoto } from "@/features/editor/export-photo";
import {
  createEditorSession,
  defaultAdjustments,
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
  const {
    projects,
    ready,
    storageError,
    importProgress,
    createProject,
    importPhotos,
    renameProject,
    deleteProject,
    deletePhoto,
    editHistories,
    undoPhotoEdit,
    redoPhotoEdit,
    resetPhotoEdit,
  } = useProjects();
  const [exporting, setExporting] = useState(false);
  const [editorMode, setEditorMode] = useState<EditorMode>("manual");
  const [history, setHistory] = useState<WorkspaceHistory>({
    entries: [null],
    index: 0,
  });
  const [recentId, setRecentId] = useState<string | undefined>(projects[0]?.id);
  const [editorSessions, setEditorSessions] = useState<Record<string, EditorSession>>({});
  const [lastEditorProjectId, setLastEditorProjectId] = useState<string>();
  const [photoSelections, setPhotoSelections] = useState<Record<string, string[]>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState("");
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const importTarget = useRef<string | undefined>(undefined);
  const selectedId = history.entries[history.index];
  const editorId = editorProjectId(selectedId);
  const isEditor = selectedId === "editor" || editorId !== undefined;
  const editingProject = projects.find((project) => project.id === editorId);
  const editorSession = editorId ? editorSessions[editorId] : undefined;
  const activePhoto = editingProject?.photos.find(
    (photo) => photo.id === editorSession?.activePhotoId,
  );
  const activeEditHistory = activePhoto ? editHistories[activePhoto.id] : undefined;
  const selectedProject = projects.find((project) => project.id === selectedId);
  const recentProject = projects.find((project) => project.id === recentId);
  const deleteTarget = projects.find((project) => project.id === deleteId);

  useEffect(() => {
    if (editorId) {
      setLastEditorProjectId(editorId);
      setRecentId(editorId);
    }
  }, [editorId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function navigate(id: string | null) {
    if (id && id !== "projects" && id !== "editor" && !editorProjectId(id)) setRecentId(id);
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
    setLastEditorProjectId(projectId);
    setRecentId(projectId);
    navigate(editorRoute(projectId));
  }

  function resumeEditor(projectId: string) {
    const session = editorSessions[projectId];
    openEditor(projectId, session?.photoIds, session?.activePhotoId);
  }

  function requestImport() {
    if (importProgress) {
      setNotice("正在导入照片，请稍候");
      return;
    }
    importTarget.current = selectedProject?.id ?? editingProject?.id;
    fileInput.current?.click();
  }

  function confirmDelete(id: string) {
    if (!deleteProject(id)) return;
    setHistory((current) => withoutProject(current, id));
    if (recentId === id) setRecentId(projects.find((project) => project.id !== id)?.id);
    if (lastEditorProjectId === id) setLastEditorProjectId(undefined);
    setEditorSessions((current) =>
      Object.fromEntries(Object.entries(current).filter(([projectId]) => projectId !== id)),
    );
    setPhotoSelections((current) =>
      Object.fromEntries(Object.entries(current).filter(([projectId]) => projectId !== id)),
    );
    setDeleteId(null);
    setNotice("项目已删除");
  }

  function saveProjectName(id: string, name: string) {
    if (renameProject(id, name)) setNotice("项目已重命名");
  }

  async function receiveFiles(files: File[], target?: string) {
    const accepted = files.filter(isPhotoFile).length;
    const skipped = files.length - accepted;
    try {
      const result = await importPhotos(files, target);
      if (result.projectId) navigate(result.projectId);
      setNotice(
        accepted
          ? `已导入 ${result.imported} 张照片${result.failed ? `，${result.failed} 张导入失败` : ""}${skipped ? `，忽略 ${skipped} 个不支持的文件` : ""}`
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

  async function exportCurrentPhoto() {
    if (!activePhoto || exporting) return;
    setExporting(true);
    try {
      await exportPhoto(activePhoto);
      setNotice("已生成导出图片");
    } catch {
      setNotice("导出失败，请确认照片可以正常预览后重试");
    } finally {
      setExporting(false);
    }
  }

  if (!ready)
    return (
      <AppShell>
        <ProductLayout>
          <p role="status" className="m-auto p-8 text-xs text-muted-foreground">
            正在读取本地照片库…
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
      activeMenu={isEditor ? "editor" : selectedId === null ? "home" : "projects"}
      onHome={() => navigate(null)}
      onProjects={() => navigate("projects")}
      onEdit={() => (lastEditorProjectId ? resumeEditor(lastEditorProjectId) : navigate("editor"))}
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
              );
          }}
        >
          {isEditor ? (
            <EditorPage
              key={editorId ?? "empty"}
              mode={editorMode}
              project={editingProject}
              session={editorId ? editorSessions[editorId] : undefined}
              editorActions={
                isEditor && editingProject && activePhoto
                  ? {
                      canUndo: Boolean(activeEditHistory?.past.length),
                      canRedo: Boolean(activeEditHistory?.future.length),
                      canReset: Object.values(activePhoto.adjustments ?? defaultAdjustments).some(
                        Boolean,
                      ),
                      canExport: Boolean(activePhoto.previewUrl),
                      exporting,
                      onUndo: () => undoPhotoEdit(editingProject.id, activePhoto.id),
                      onRedo: () => redoPhotoEdit(editingProject.id, activePhoto.id),
                      onReset: () => resetPhotoEdit(editingProject.id, activePhoto.id),
                      onExport: exportCurrentPhoto,
                    }
                  : undefined
              }
              onSelect={(photoId) => {
                if (!editorId) return;
                setEditorSessions((current) => ({
                  ...current,
                  [editorId]: { ...current[editorId], activePhotoId: photoId },
                }));
              }}
              onBack={() => navigate(editorId ?? "projects")}
              onChooseProject={() => navigate("projects")}
            />
          ) : selectedProject ? (
            <ProjectPage
              key={selectedProject.id}
              project={selectedProject}
              onImport={requestImport}
              onHome={() => navigate("projects")}
              onRename={(name) => saveProjectName(selectedProject.id, name)}
              onDelete={() => setDeleteId(selectedProject.id)}
              onDeletePhoto={(photoId) => {
                if (deletePhoto(selectedProject.id, photoId)) setNotice("照片已删除");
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
              onImport={requestImport}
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
              {selectedProject || editingProject
                ? `添加照片到「${(selectedProject ?? editingProject)?.name}」`
                : "导入照片，创建新项目"}
            </p>
            <p className="text-xs text-muted-foreground">松开鼠标即可批量导入</p>
          </div>
        )}
      </ProductLayout>

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={photoAccept}
        hidden
        aria-label="选择照片"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) void receiveFiles(files, importTarget.current);
          event.target.value = "";
        }}
      />

      {createOpen && (
        <ProjectNameDialog
          open
          onOpenChange={setCreateOpen}
          onSave={(name) => navigate(createProject(name))}
        />
      )}
      {deleteTarget && (
        <DeleteProjectDialog
          project={deleteTarget}
          onCancel={() => setDeleteId(null)}
          onConfirm={() => confirmDelete(deleteTarget.id)}
        />
      )}
      {(notice || storageError || importProgress) && (
        <Card
          role={storageError ? "alert" : "status"}
          className="fixed right-4 bottom-4 z-40 rounded-xl px-4 py-3 text-xs shadow-sm"
        >
          {storageError ||
            (importProgress
              ? `正在导入并解析照片 ${importProgress.completed}/${importProgress.total}…`
              : notice)}
        </Card>
      )}
    </AppShell>
  );
}
