export type PhotoMetadata = {
  iso?: number;
  focalLength?: number;
  lensRange?: [number, number];
  aperture?: number;
  exposureTime?: number;
  exposureBias?: number;
  make?: string;
  model?: string;
  lensModel?: string;
  capturedAt?: string;
  width?: number;
  height?: number;
  orientation?: number;
  bitDepth?: number;
  whiteBalanceCoefficients?: number[];
};

function positiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

export async function readPhotoMetadata(
  source: Blob | string | Uint8Array,
): Promise<PhotoMetadata> {
  try {
    const { parse } = await import("exifr");
    const tags: Record<string, unknown> | undefined = await parse(source, {
      pick: [
        "ISO",
        "FocalLength",
        "FNumber",
        "ExposureTime",
        "LensInfo",
        "DNGLensInfo",
        "Make",
        "Model",
        "LensModel",
        "DateTimeOriginal",
        "ExifImageWidth",
        "ExifImageHeight",
        "ImageWidth",
        "ImageHeight",
        "Orientation",
        "ExposureCompensation",
      ],
      gps: false,
      translateValues: false,
    });
    if (!tags) return {};
    const lens = tags.LensInfo ?? tags.DNGLensInfo;
    const minFocal = Array.isArray(lens) ? positiveNumber(lens[0]) : undefined;
    const maxFocal = Array.isArray(lens) ? positiveNumber(lens[1]) : undefined;

    return {
      iso: positiveNumber(tags.ISO),
      focalLength: positiveNumber(tags.FocalLength),
      lensRange: minFocal && maxFocal && minFocal <= maxFocal ? [minFocal, maxFocal] : undefined,
      aperture: positiveNumber(tags.FNumber),
      exposureTime: positiveNumber(tags.ExposureTime),
      make: typeof tags.Make === "string" ? tags.Make.trim() : undefined,
      model: typeof tags.Model === "string" ? tags.Model.trim() : undefined,
      lensModel: typeof tags.LensModel === "string" ? tags.LensModel.trim() : undefined,
      capturedAt:
        tags.DateTimeOriginal instanceof Date
          ? tags.DateTimeOriginal.toISOString()
          : typeof tags.DateTimeOriginal === "string"
            ? tags.DateTimeOriginal
            : undefined,
      width: positiveNumber(tags.ExifImageWidth ?? tags.ImageWidth),
      height: positiveNumber(tags.ExifImageHeight ?? tags.ImageHeight),
      orientation: positiveNumber(tags.Orientation),
      exposureBias:
        typeof tags.ExposureCompensation === "number" && Number.isFinite(tags.ExposureCompensation)
          ? tags.ExposureCompensation
          : undefined,
    };
  } catch {
    // Missing EXIF, unsupported formats, and unreadable files all have an empty info row.
    return {};
  }
}

/** Normalize the date prefix without shifting the capture time or its timezone. */
export function formatCapturedAt(value?: string) {
  return (
    value
      ?.trim()
      .replace(
        /^(\d{4})[-:/](\d{1,2})[-:/](\d{1,2})(?=$|[T\s])/,
        (_, year: string, month: string, day: string) =>
          `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
      ) || "—"
  );
}

export function formatPhotoMetadata(metadata: PhotoMetadata) {
  const decimal = (value: number) => String(Number(value.toFixed(1)));
  const focal = positiveNumber(metadata.focalLength);
  const [minFocal, maxFocal] = metadata.lensRange ?? [];
  const range =
    minFocal && maxFocal && minFocal !== maxFocal
      ? `${decimal(minFocal)}–${decimal(maxFocal)}@`
      : "";
  const exposure = positiveNumber(metadata.exposureTime);
  let shutter = "—";
  if (exposure) {
    const reciprocal = Math.round(1 / exposure);
    shutter =
      exposure < 1 && Math.abs(1 / exposure - reciprocal) < reciprocal * 0.02
        ? `1/${reciprocal}s`
        : `${Number(exposure.toPrecision(3))}s`;
  }

  return [
    {
      label: "感光度",
      value: positiveNumber(metadata.iso) ? `ISO ${Math.round(metadata.iso!)}` : "—",
    },
    { label: "焦距", value: focal ? `${range}${decimal(focal)} mm` : "—" },
    {
      label: "光圈",
      value: positiveNumber(metadata.aperture) ? `f/${decimal(metadata.aperture!)}` : "—",
    },
    { label: "快门速度", value: shutter },
  ];
}
