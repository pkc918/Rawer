import type { ProjectPhoto } from "@/features/projects/types";
import { validateMasks } from "./masks";
import { validateGeometry } from "./geometry";
import { createPhotoEditorState, type PhotoEditorState } from "./editor-parameters";

export const editorComponentKeys = [
  "light",
  "color",
  "effects",
  "curves",
  "mixer",
  "grading",
  "details",
  "optics",
  "lensBlur",
  "calibration",
  "crop",
  "masks",
  "retouch",
  "blemishes",
] as const;

/** One sidecar per original. Component values never share a flat parameter bag. */
export type PhotoEditDocument = {
  version: 1;
  editorState: PhotoEditorState;
};

export function createPhotoEditDocument(photo: ProjectPhoto): PhotoEditDocument {
  return { version: 1, editorState: createPhotoEditorState(photo) };
}

const optionalLegacyComponents = new Set(["crop", "retouch", "blemishes", "masks"]);

export function readPhotoEditDocument(
  photo: ProjectPhoto,
  document: PhotoEditDocument,
): PhotoEditorState {
  if (document.version !== 1) throw new Error("照片配置文件版本暂不支持");
  const state = document.editorState;
  if (
    !state?.source ||
    !editorComponentKeys.every(
      (key) =>
        (optionalLegacyComponents.has(key) &&
          state.values?.[key] === undefined &&
          state.defaults?.[key] === undefined) ||
        (state.values?.[key] &&
          typeof state.values[key] === "object" &&
          !Array.isArray(state.values[key]) &&
          state.defaults?.[key] &&
          typeof state.defaults[key] === "object" &&
          !Array.isArray(state.defaults[key])),
    )
  )
    throw new Error("照片配置文件缺少组件参数");
  if (
    [state.defaults, state.values].some((groups) =>
      Object.keys(groups).some(
        (key) => !editorComponentKeys.includes(key as (typeof editorComponentKeys)[number]),
      ),
    )
  )
    throw new Error("照片配置文件包含未知组件参数");
  if (state.values.masks) validateMasks(state.values.masks);
  if (state.defaults.masks) validateMasks(state.defaults.masks);
  if (state.geometry !== undefined) validateGeometry(state.geometry);
  return createPhotoEditorState({ ...photo, editorState: state });
}
