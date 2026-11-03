import { useEffect, useRef, useState } from "react";
import { demoProjects } from "./demo-projects";
import type { PhotoAdjustments, Project, ProjectPhoto } from "./types";

const rawExtensions = [
  "arw",
  "cr2",
  "cr3",
  "dng",
  "nef",
  "nrw",
  "orf",
  "pef",
  "raf",
  "raw",
  "rw2",
  "srw",
];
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

function createId(): string {
  return (
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")
  );
}

export function isPhotoFile(file: Pick<File, "name" | "type">): boolean {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (
    file.type.startsWith("image/") || [...rawExtensions, ...previewExtensions].includes(extension)
  );
}

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>(demoProjects);
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function createProject(name: string, photos: ProjectPhoto[] = []) {
    const now = new Date().toISOString();
    const project: Project = {
      id: createId(),
      name: name.trim() || "未命名项目",
      createdAt: now,
      updatedAt: now,
      photos,
    };
    setProjects((current) => [project, ...current]);
    return project.id;
  }

  function importPhotos(files: File[], projectId?: string) {
    const photos: ProjectPhoto[] = files.filter(isPhotoFile).map((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      let previewUrl: string | undefined;
      if (!rawExtensions.includes(extension)) {
        previewUrl = URL.createObjectURL(file);
        previewUrls.current.add(previewUrl);
      }
      return { id: createId(), name: file.name, file, previewUrl };
    });
    if (photos.length === 0) return undefined;
    if (!projectId) return createProject(`未命名项目 ${projects.length + 1}`, photos);
    const updatedAt = new Date().toISOString();
    setProjects((current) =>
      current.map((project) =>
        project.id === projectId
          ? { ...project, updatedAt, photos: [...project.photos, ...photos] }
          : project,
      ),
    );
    return projectId;
  }

  function renameProject(id: string, name: string): boolean {
    const trimmed = name.trim();
    const existing = projects.find((project) => project.id === id);
    if (!trimmed || trimmed.length > 80 || !existing) return false;
    if (existing.name === trimmed) return true;
    const updatedAt = new Date().toISOString();
    setProjects((current) =>
      current.map((project) =>
        project.id === id ? { ...project, name: trimmed, updatedAt } : project,
      ),
    );
    return true;
  }

  function deleteProject(id: string): boolean {
    const project = projects.find((item) => item.id === id);
    if (!project) return false;
    for (const photo of project.photos) {
      if (photo.previewUrl && previewUrls.current.delete(photo.previewUrl)) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    }
    setProjects((current) => current.filter((item) => item.id !== id));
    return true;
  }

  function deletePhoto(projectId: string, photoId: string): boolean {
    const photo = projects
      .find((project) => project.id === projectId)
      ?.photos.find((item) => item.id === photoId);
    if (!photo) return false;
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
    const photo = projects
      .find((project) => project.id === projectId)
      ?.photos.find((item) => item.id === photoId);
    if (!photo) return;
    if (
      (photo.adjustments?.exposure ?? 0) === adjustments.exposure &&
      (photo.adjustments?.contrast ?? 0) === adjustments.contrast &&
      (photo.adjustments?.saturation ?? 0) === adjustments.saturation
    )
      return;
    const updatedAt = new Date().toISOString();
    setProjects((current) =>
      current.map((project) =>
        project.id === projectId
          ? {
              ...project,
              updatedAt,
              photos: project.photos.map((item) =>
                item.id === photoId ? { ...item, adjustments } : item,
              ),
            }
          : project,
      ),
    );
  }

  return {
    projects,
    createProject,
    importPhotos,
    renameProject,
    deleteProject,
    deletePhoto,
    updatePhotoAdjustments,
  };
}
