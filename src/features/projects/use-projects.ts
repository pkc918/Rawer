import { createId } from "@/lib/id";
import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { LatestSaveQueue } from "@/features/editor/latest-save-queue";
import type { PhotoAdjustments, Project, ProjectPhoto } from "./types";
import {
  createStoredProject,
  deleteStoredPhoto,
  deleteStoredProject,
  loadProjects,
  rawExtensions,
  renameStoredProject,
  saveProjects,
  storeImportedPhoto,
} from "./photo-storage";
import {
  applyPhotoParameterEdit,
  initializePhotoEditor,
  type ParameterAction,
  type ParameterHistory,
  type PhotoEditSnapshot,
} from "@/features/editor/editor-parameters";
import type { RawPreviewInfo } from "@/features/editor/raw-engine";
import type { AgentParameterChanges } from "@rawer/shared";

const previewExtensions = [
  "avif",
  "bmp",
  "gif",
  "heic",
  "heif",
  "jpeg",
  "jpg",
  "png",
  "tif",
  "tiff",
  "webp",
];
export const photoAccept = ["image/*", ...rawExtensions.map((extension) => `.${extension}`)].join(
  ",",
);

export function isPhotoFile(file: Pick<File, "name" | "type">): boolean {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (
    file.type.startsWith("image/") || [...rawExtensions, ...previewExtensions].includes(extension)
  );
}

export function useProjects() {
  const [{ projects, editHistories }, setProjectState] = useState<{
    projects: Project[];
    editHistories: Record<string, ParameterHistory>;
  }>({ projects: [], editHistories: {} });
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [importProgress, setImportProgress] = useState<{ completed: number; total: number }>();
  const loaded = useRef(false);
  const [saveQueue] = useState(
    () =>
      new LatestSaveQueue<Project[]>(
        async (value) => {
          await saveProjects(value);
          setStorageError("");
        },
        250,
        () => setStorageError("照片库保存失败，请检查可用存储空间后重试"),
      ),
  );
  const importing = useRef(false);
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const previewUrls = useRef(new Set<string>());

  function setProjects(update: (current: Project[]) => Project[]) {
    setProjectState((current) => ({ ...current, projects: update(current.projects) }));
  }

  useEffect(() => {
    let cancelled = false;
    const urls = previewUrls.current;
    void loadProjects()
      .then((stored) => {
        if (cancelled) {
          stored?.forEach((project) =>
            project.photos.forEach((photo) => {
              if (photo.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(photo.previewUrl);
            }),
          );
          return;
        }
        stored?.forEach((project) =>
          project.photos.forEach((photo) => {
            if (photo.previewUrl?.startsWith("blob:")) urls.add(photo.previewUrl);
          }),
        );
        if (stored) setProjectState({ projects: stored, editHistories: {} });
        loaded.current = true;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setStorageError("无法读取本地照片库，请重新打开应用后重试");
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    if (!ready || !loaded.current) return;
    saveQueue.schedule(projects);
  }, [projects, ready, saveQueue]);

  useEffect(() => {
    const flush = () => {
      void saveQueue.flush().catch(() => {});
    };
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      flush();
    };
  }, [saveQueue]);

  async function createProject(name: string, photos: ProjectPhoto[] = []): Promise<string> {
    const now = new Date().toISOString();
    const normalized = name.trim() || "未命名项目";
    if (isTauri()) {
      const project = await createStoredProject(normalized);
      setProjects((current) => [{ ...project, photos }, ...current]);
      return project.id;
    }
    const project: Project = {
      id: createId(),
      name: normalized,
      createdAt: now,
      updatedAt: now,
      photos,
    };
    setProjects((current) => [project, ...current]);
    return project.id;
  }

  async function importPhotos(files: File[], projectId?: string) {
    if (!loaded.current) throw new Error("照片库尚未就绪");
    if (importing.current) throw new Error("正在导入照片，请稍候");
    const accepted = files.filter(isPhotoFile);
    if (!accepted.length) return { projectId: undefined, imported: 0, failed: 0 };
    const photos: ProjectPhoto[] = [];
    let failed = 0;
    importing.current = true;
    setImportProgress({ completed: 0, total: accepted.length });
    try {
      const existing = projectsRef.current.find((project) => project.id === projectId);
      const targetId =
        existing?.id ?? (await createProject(`未命名项目 ${projectsRef.current.length + 1}`));
      for (const [index, file] of accepted.entries()) {
        try {
          const photo = await storeImportedPhoto(file, { projectId: targetId });
          if (photo.previewUrl?.startsWith("blob:")) previewUrls.current.add(photo.previewUrl);
          photos.push(photo);
        } catch {
          failed += 1;
        }
        setImportProgress({ completed: index + 1, total: accepted.length });
      }
      if (!photos.length) {
        if (!existing) await deleteProject(targetId);
        return { projectId: undefined, imported: 0, failed };
      }
      const now = new Date().toISOString();
      setProjects((current) =>
        existing
          ? current.map((project) =>
              project.id === targetId
                ? { ...project, updatedAt: now, photos: [...project.photos, ...photos] }
                : project,
            )
          : [
              {
                ...(current.find((project) => project.id === targetId) ?? {
                  id: targetId,
                  name: `未命名项目 ${current.length}`,
                  createdAt: now,
                  updatedAt: now,
                }),
                photos,
              },
              ...current.filter((project) => project.id !== targetId),
            ],
      );
      return { projectId: targetId, imported: photos.length, failed };
    } finally {
      importing.current = false;
      setImportProgress(undefined);
    }
  }

  async function refreshProjects() {
    try {
      const stored = await loadProjects();
      if (!stored) return false;
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.current.clear();
      stored.forEach((project) =>
        project.photos.forEach((photo) => {
          if (photo.previewUrl?.startsWith("blob:")) previewUrls.current.add(photo.previewUrl);
        }),
      );
      setProjectState({ projects: stored, editHistories: {} });
      loaded.current = true;
      setStorageError("");
      return true;
    } catch {
      setStorageError("无法重新读取项目文件夹，请检查文件权限后重试");
      return false;
    }
  }

  async function renameProject(id: string, name: string): Promise<{ ok: boolean; error?: string }> {
    const trimmed = name.trim();
    const existing = projects.find((project) => project.id === id);
    if (!trimmed || trimmed.length > 80 || !existing) return { ok: false, error: "项目名称无效" };
    if (existing.name === trimmed) return { ok: true };
    if (isTauri()) {
      try {
        await renameStoredProject(id, trimmed);
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "无法重命名项目文件夹",
        };
      }
    }
    const updatedAt = new Date().toISOString();
    setProjects((current) =>
      current.map((project) =>
        project.id === id ? { ...project, name: trimmed, updatedAt } : project,
      ),
    );
    return { ok: true };
  }

  async function deleteProject(id: string): Promise<boolean> {
    const project = projects.find((item) => item.id === id);
    if (!project) return false;
    if (isTauri()) {
      try {
        await deleteStoredProject(id);
      } catch {
        setStorageError("无法删除项目文件夹，请检查文件权限后重试");
        return false;
      }
    }
    for (const photo of project.photos) {
      if (photo.previewUrl && previewUrls.current.delete(photo.previewUrl)) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    }
    setProjects((current) => current.filter((item) => item.id !== id));
    return true;
  }

  async function deletePhoto(projectId: string, photoId: string): Promise<boolean> {
    const photo = projects
      .find((project) => project.id === projectId)
      ?.photos.find((item) => item.id === photoId);
    if (!photo) return false;
    if (isTauri() && photo.assetId) {
      try {
        await deleteStoredPhoto(photo.assetId);
      } catch {
        setStorageError("无法删除照片文件，请检查文件权限后重试");
        return false;
      }
    }
    const updatedAt = new Date().toISOString();
    if (photo.previewUrl && previewUrls.current.delete(photo.previewUrl)) {
      URL.revokeObjectURL(photo.previewUrl);
    }
    setProjects((current) =>
      current.map((project) =>
        project.id === projectId
          ? { ...project, updatedAt, photos: project.photos.filter((item) => item.id !== photoId) }
          : project,
      ),
    );
    return true;
  }

  function updatePhotoAdjustments(
    projectId: string,
    photoId: string,
    adjustments: PhotoAdjustments,
  ) {
    applyPhotoEdit(projectId, photoId, { type: "adjust", adjustments });
  }

  function applyPhotoEdit(projectId: string, photoId: string, action: ParameterAction) {
    const updatedAt = new Date().toISOString();
    setProjectState((current) => {
      const photo = current.projects
        .find((project) => project.id === projectId)
        ?.photos.find((item) => item.id === photoId);
      if (!photo) return current;
      const edited = applyPhotoParameterEdit(photo, current.editHistories[photoId], action);
      if (!edited) return current;
      return {
        editHistories: { ...current.editHistories, [photoId]: edited.history },
        projects: current.projects.map((project) =>
          project.id === projectId
            ? {
                ...project,
                updatedAt,
                photos: project.photos.map((item) => (item.id === photoId ? edited.photo : item)),
              }
            : project,
        ),
      };
    });
  }

  function initializePhoto(projectId: string, photoId: string, info: RawPreviewInfo) {
    setProjectState((current) => {
      const photo = current.projects
        .find((p) => p.id === projectId)
        ?.photos.find((p) => p.id === photoId);
      if (!photo) return current;
      const initialized = initializePhotoEditor(photo, info, current.editHistories[photoId]);
      if (!initialized) return current;
      return {
        ...current,
        editHistories: initialized.history
          ? { ...current.editHistories, [photoId]: initialized.history }
          : current.editHistories,
        projects: current.projects.map((p) =>
          p.id !== projectId
            ? p
            : { ...p, photos: p.photos.map((v) => (v.id === photoId ? initialized.photo : v)) },
        ),
      };
    });
  }

  return {
    projects,
    ready,
    storageError,
    importProgress,
    createProject,
    importPhotos,
    refreshProjects,
    renameProject,
    deleteProject,
    deletePhoto,
    updatePhotoAdjustments,
    updatePhotoAgentParameters: (
      projectId: string,
      photoId: string,
      changes: AgentParameterChanges,
      baseValues?: PhotoEditSnapshot,
    ) => applyPhotoEdit(projectId, photoId, { type: "agent", changes, baseValues }),
    initializePhoto,
    updatePhotoParameters: (
      projectId: string,
      photoId: string,
      state: import("@/features/editor/editor-parameters").PhotoEditorState,
    ) => applyPhotoEdit(projectId, photoId, { type: "parameters", state }),
    editHistories,
    undoPhotoEdit: (projectId: string, photoId: string) =>
      applyPhotoEdit(projectId, photoId, { type: "undo" }),
    redoPhotoEdit: (projectId: string, photoId: string) =>
      applyPhotoEdit(projectId, photoId, { type: "redo" }),
    resetPhotoEdit: (projectId: string, photoId: string) =>
      applyPhotoEdit(projectId, photoId, { type: "reset" }),
  };
}
