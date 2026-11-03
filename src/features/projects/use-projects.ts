import { useEffect, useRef, useState } from "react";
import { demoProjects } from "./demo-projects";
import type { Project, ProjectPhoto } from "./types";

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
    const project: Project = {
      id: createId(),
      name: name.trim() || "未命名项目",
      createdAt: new Date().toISOString(),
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
    setProjects((current) =>
      current.map((project) =>
        project.id === projectId ? { ...project, photos: [...project.photos, ...photos] } : project,
      ),
    );
    return projectId;
  }

  return { projects, createProject, importPhotos };
}
