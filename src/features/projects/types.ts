import type { MaskSettings } from "@/features/editor/masks";
import { i18n } from "@/i18n";
import type { RetouchSettings } from "@/features/editor/retouch";
import type { GeometrySettings } from "@/features/editor/geometry";
import type { CropSettings } from "@/features/editor/crop";
import type { CalibrationSettings } from "@/features/editor/calibration";
import type { LensBlurSettings } from "@/features/editor/lens-blur";
import type { OpticsSettings } from "@/features/editor/optics";
import type { DetailSettings } from "@/features/editor/details";
import type { GradingSettings } from "@/features/editor/color-grading";
import type { CurveSettings } from "@/features/editor/curves";
import type { MixerSettings } from "@/features/editor/color-mixer";

export type PhotoAdjustments = {
  engineVersion?: number;
  crop?: CropSettings;
  geometry?: GeometrySettings;
  exposure: number;
  contrast: number;
  saturation: number;
  highlights?: number;
  shadows?: number;
  whites?: number;
  blacks?: number;
  temperature?: number;
  temperatureKelvin?: number;
  tint?: number;
  tintAbsolute?: number;
  vibrance?: number;
  texture?: number;
  clarity?: number;
  dehaze?: number;
  vignette?: number;
  grain?: number;
  grainSize?: number;
  grainRoughness?: number;
  curves?: CurveSettings;
  mixer?: MixerSettings;
  grading?: GradingSettings;
  calibration?: CalibrationSettings;
  details?: DetailSettings;
  optics?: OpticsSettings;
  lensBlur?: LensBlurSettings;
  masks?: MaskSettings;
  retouch?: RetouchSettings;
  blemishes?: RetouchSettings;
};

export type ProjectPhoto = {
  id: string;
  name: string;
  previewUrl?: string;
  file?: File;
  adjustments?: PhotoAdjustments;
  editorState?: import("@/features/editor/editor-parameters").PhotoEditorState;
  thumbnailUrl?: string;
  assetId?: string;
  originalPath?: string;
  byteLength?: number;
  metadata?: PhotoMetadata;
  metadataStatus?: "ready" | "unavailable";
  previewKind?: "original" | "embedded" | "developed" | "none";
  isRaw?: boolean;
};

export type Project = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  photos: ProjectPhoto[];
};

export type ProjectSort = "updated" | "newest" | "oldest" | "name";

export const formatProjectDate = (date: string) =>
  new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(date));

export function visibleProjects(projects: Project[], query: string, sort: ProjectSort): Project[] {
  const search = query.trim().toLocaleLowerCase();
  return projects
    .filter((project) => project.name.toLocaleLowerCase().includes(search))
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, i18n.resolvedLanguage);
      if (sort === "updated") {
        return (
          Date.parse(b.updatedAt) - Date.parse(a.updatedAt) ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt)
        );
      }
      const difference = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      return sort === "newest" ? difference : -difference;
    });
}

export function recentlyModifiedProjects(projects: Project[]): Project[] {
  return visibleProjects(projects, "", "updated").slice(0, 6);
}
import type { PhotoMetadata } from "@/features/editor/photo-metadata";
