import { useEffect, useRef, useState, type DragEvent } from "react";
import { Images } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProductLayout } from "@/components/layout/ProductLayout";
import { Card } from "@/components/ui/card";
import { EditorPage } from "@/features/editor/EditorPage";
import {
  createEditorSession,
  editorProjectId,
  editorRoute,
  type EditorSession,
} from "@/features/editor/editor-state";
import { HomePage } from "./HomePage";
import { ProjectPage } from "./ProjectPage";
import { ProjectNameDialog } from "./components/ProjectNameDialog";
import { DeleteProjectDialog } from "./components/DeleteProjectDialog";
import { withoutProject, type WorkspaceHistory } from "./workspace-navigation";
import { isPhotoFile, photoAccept, useProjects } from "./use-projects";

export function Workspace() {
  const {
    projects,
    createProject,
    importPhotos,
    renameProject,
    deleteProject,
    deletePhoto,
    updatePhotoAdjustments,
  } = useProjects();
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

  function receiveFiles(files: File[], target?: string) {
    const accepted = files.filter(isPhotoFile).length;
    const projectId = importPhotos(files, target);
    if (projectId) navigate(projectId);
    const skipped = files.length - accepted;
    setNotice(
      accepted
        ? `已导入 ${accepted} 张照片${skipped ? `，忽略 ${skipped} 个不支持的文件` : ""}`
        : "请选择照片文件",
    );
  }

  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  }

  return (
    <AppShell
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
          className={
            isEditor ? "flex h-full min-h-0 min-w-0 flex-col" : "min-h-[calc(100svh-2.75rem)]"
          }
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
              receiveFiles(
                Array.from(event.dataTransfer.files),
                selectedProject?.id ?? editingProject?.id,
              );
          }}
        >
          {isEditor ? (
            <EditorPage
              key={editorId ?? "empty"}
              project={editingProject}
              session={editorId ? editorSessions[editorId] : undefined}
              onSelect={(photoId) => {
                if (!editorId) return;
                setEditorSessions((current) => ({
                  ...current,
                  [editorId]: { ...current[editorId], activePhotoId: photoId },
                }));
              }}
              onAdjust={(photoId, adjustments) => {
                if (editorId) updatePhotoAdjustments(editorId, photoId, adjustments);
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
          if (files.length) receiveFiles(files, importTarget.current);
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
      {notice && (
        <Card
          role="status"
          className="fixed right-4 bottom-4 z-40 rounded-xl px-4 py-3 text-xs shadow-sm"
        >
          {notice}
        </Card>
      )}
      {isDragging && (
        <div className="pointer-events-none fixed top-11 right-0 bottom-0 left-13 z-40 flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-primary/25 bg-background/90 backdrop-blur-sm">
          <Images aria-hidden="true" className="size-10 text-muted-foreground" strokeWidth={1.3} />
          <p className="text-base font-medium">
            {selectedProject || editingProject
              ? `添加照片到「${(selectedProject ?? editingProject)?.name}」`
              : "导入照片，创建新项目"}
          </p>
          <p className="text-xs text-muted-foreground">松开鼠标即可批量导入</p>
        </div>
      )}
    </AppShell>
  );
}
