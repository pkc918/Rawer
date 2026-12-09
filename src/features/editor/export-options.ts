import type { CreatorContactInfo, PhotoMetadata } from "./photo-metadata";
import type { ExportImageSize } from "./export-size";

export const photoExportFormats = ["png", "jpeg"] as const;

export type PhotoExportFormat = (typeof photoExportFormats)[number];

export type PhotoExportMetadata = Pick<
  PhotoMetadata,
  "artist" | "copyright" | "description" | "credit" | "creatorContactInfo"
>;

export type PhotoExportOptions = {
  fileName: string;
  format: PhotoExportFormat;
  imageSize?: ExportImageSize;
  metadata?: PhotoExportMetadata;
  directory?: string;
};

export const exportExtensions: Record<PhotoExportFormat, string> = {
  png: ".png",
  jpeg: ".jpg",
};

const reservedName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i;
const text = (value?: string) => value?.trim() || undefined;

export function exportMetadataFor(metadata?: PhotoMetadata): PhotoExportMetadata | undefined {
  if (!metadata) return;
  const source = metadata.creatorContactInfo;
  const contact: CreatorContactInfo | undefined = source
    ? {
        city: text(source.city),
        country: text(source.country),
        address: text(source.address),
        postalCode: text(source.postalCode),
        phone: text(source.phone),
        email: text(source.email),
        website: text(source.website),
      }
    : undefined;
  const result: PhotoExportMetadata = {
    artist: text(metadata.artist),
    copyright: text(metadata.copyright),
    description: text(metadata.description),
    credit: text(metadata.credit),
    creatorContactInfo: contact && Object.values(contact).some(Boolean) ? contact : undefined,
  };
  return Object.values(result).some(Boolean) ? result : undefined;
}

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
