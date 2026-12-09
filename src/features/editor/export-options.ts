import type { ExportImageSize } from "./export-size";

export const photoExportFormats = ["png", "jpeg"] as const;

export type PhotoExportFormat = (typeof photoExportFormats)[number];

export type PhotoExportOptions = {
  fileName: string;
  format: PhotoExportFormat;
  imageSize?: ExportImageSize;
  directory?: string;
};

export const exportExtensions: Record<PhotoExportFormat, string> = {
  png: ".png",
  jpeg: ".jpg",
};

const reservedName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i;

export function defaultExportName(source: string) {
  const stem = source.replace(/\.[^.]+$/, "").replace(/[/\\:<>|"?*\p{Cc}]/gu, "_");
  const name = `${stem.trim() || "photo"}-edited`;
  return exportFileName(name) ?? `_${name}`;
}

export function exportFileName(value: string): string | undefined {
  const name = value.trim().replace(/\.(?:png|jpe?g)$/i, "");
  if (
    !name ||
    /[. ]$/.test(name) ||
    /[/\\:<>|"?*\p{Cc}]/u.test(name) ||
    reservedName.test(name.split(".")[0].trimEnd())
  ) {
    return undefined;
  }
  return name;
}
