import type { PhotoAdjustments, Project } from "@/features/projects/types";

export type EditorMode = "manual" | "ai";

export type EditorSession = {
  projectId: string;
  photoIds: string[];
  activePhotoId: string;
};

export const defaultAdjustments: PhotoAdjustments = { exposure: 0, contrast: 0, saturation: 0 };

export function previewFilter(adjustments: PhotoAdjustments): string {
  return `brightness(${2 ** adjustments.exposure}) contrast(${1 + adjustments.contrast / 100}) saturate(${1 + adjustments.saturation / 100})`;
}

export function createEditorSession(
  project: Project,
  photoIds?: string[],
  activePhotoId?: string,
): EditorSession | null {
  const requested = photoIds ? new Set(photoIds) : undefined;
  const photos = project.photos.filter((photo) => !requested || requested.has(photo.id));
  if (!photos.length) return null;
  return {
    projectId: project.id,
    photoIds: photos.map((photo) => photo.id),
    activePhotoId: photos.some((photo) => photo.id === activePhotoId)
      ? activePhotoId!
      : photos[0].id,
  };
}

export const editorRoute = (projectId: string) => `editor:${projectId}`;
export const editorProjectId = (route: string | null) =>
  route?.startsWith("editor:") ? route.slice(7) : undefined;
