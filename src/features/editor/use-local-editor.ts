import { useEffect, useRef, useState } from "react";
import { savePhotoEdits, storeImportedPhoto } from "@/features/projects/photo-storage";
import { LatestSaveQueue } from "./latest-save-queue";
import { createPhotoEditDocument } from "./photo-edit-document";
import { isPhotoFile } from "@/features/projects/use-projects";
import type { ProjectPhoto } from "@/features/projects/types";
import {
  applyPhotoParameterEdit,
  initializePhotoEditor,
  type ParameterAction,
  type ParameterHistory,
} from "./editor-parameters";
import type { RawPreviewInfo } from "./raw-engine";

export function useLocalEditor() {
  const [state, setState] = useState<{
    photos: ProjectPhoto[];
    activePhotoId?: string;
    histories: Record<string, ParameterHistory>;
  }>({ photos: [], histories: {} });
  const [progress, setProgress] = useState<{ completed: number; total: number }>();
  const [storageError, setStorageError] = useState("");
  const savedEdits = useRef(new Map<string, string>());
  const [saves] = useState(() => {
    const saved = savedEdits.current;
    return new LatestSaveQueue<ProjectPhoto[]>(
      async (photos) => {
        const changed = photos.filter(
          (photo) => saved.get(photo.id) !== JSON.stringify(createPhotoEditDocument(photo)),
        );
        if (changed.length) {
          await savePhotoEdits(changed);
          changed.forEach((photo) =>
            saved.set(photo.id, JSON.stringify(createPhotoEditDocument(photo))),
          );
        }
        setStorageError("");
      },
      250,
      () => setStorageError("照片配置保存失败，请检查可用存储空间后重试"),
    );
  });
  const importing = useRef(false);
  const previewUrls = useRef(new Set<string>());
  const mounted = useRef(false);

  useEffect(() => {
    if (state.photos.length) saves.schedule(state.photos);
  }, [state.photos, saves]);
  useEffect(() => {
    const flush = () => {
      void saves.flush().catch(() => {});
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
  }, [saves]);

  useEffect(() => {
    mounted.current = true;
    const urls = previewUrls.current;
    return () => {
      mounted.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  async function importPhotos(files: File[]) {
    if (importing.current) throw new Error("正在打开照片，请稍候");
    const accepted = files.filter(isPhotoFile);
    const photos: ProjectPhoto[] = [];
    let failed = 0;
    importing.current = true;
    setProgress({ completed: 0, total: accepted.length });
    try {
      await saves.flush();
      for (const [index, file] of accepted.entries()) {
        try {
          const photo = await storeImportedPhoto(file, { persist: false });
          if (!mounted.current) {
            if (photo.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(photo.previewUrl);
            return { imported: 0, failed };
          }
          if (photo.previewUrl?.startsWith("blob:")) previewUrls.current.add(photo.previewUrl);
          savedEdits.current.set(photo.id, JSON.stringify(createPhotoEditDocument(photo)));
          photos.push(photo);
        } catch {
          failed += 1;
        }
        if (mounted.current) setProgress({ completed: index + 1, total: accepted.length });
      }
      if (photos.length && mounted.current) {
        setState((current) => ({
          ...current,
          photos: [
            ...current.photos.map((photo) => photos.find((item) => item.id === photo.id) ?? photo),
            ...photos.filter(
              (photo, index) =>
                !current.photos.some((item) => item.id === photo.id) &&
                photos.findIndex((item) => item.id === photo.id) === index,
            ),
          ],
          histories: Object.fromEntries(
            Object.entries(current.histories).filter(
              ([id]) => !photos.some((photo) => photo.id === id),
            ),
          ),
          activePhotoId: photos[0].id,
        }));
      }
      return { imported: photos.length, failed };
    } finally {
      importing.current = false;
      if (mounted.current) setProgress(undefined);
    }
  }

  function applyEdit(photoId: string, action: ParameterAction) {
    setState((current) => {
      const photo = current.photos.find((item) => item.id === photoId);
      if (!photo) return current;
      const edited = applyPhotoParameterEdit(photo, current.histories[photoId], action);
      if (!edited) return current;
      return {
        ...current,
        histories: { ...current.histories, [photoId]: edited.history },
        photos: current.photos.map((item) => (item.id === photoId ? edited.photo : item)),
      };
    });
  }

  return {
    ...state,
    progress,
    storageError,
    importPhotos,
    applyEdit,
    initializePhoto: (photoId: string, info: RawPreviewInfo) =>
      setState((current) => {
        const photo = current.photos.find((p) => p.id === photoId);
        if (!photo) return current;
        const initialized = initializePhotoEditor(photo, info, current.histories[photoId]);
        if (!initialized) return current;
        return {
          ...current,
          photos: current.photos.map((p) => (p.id === photoId ? initialized.photo : p)),
          histories: initialized.history
            ? { ...current.histories, [photoId]: initialized.history }
            : current.histories,
        };
      }),
    selectPhoto: (activePhotoId: string) => setState((current) => ({ ...current, activePhotoId })),
  };
}
