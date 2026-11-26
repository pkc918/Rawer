/** Tool edits use explicit white-balance units; omitted fields retain their values. */
export type ColorChanges = {
  temperature?: number;
  temperatureKelvin?: number;
  tint?: number;
  tintAbsolute?: number;
  vibrance?: number;
  saturation?: number;
  resetWhiteBalance?: true;
};

export const colorParameterRanges = {
  temperature: [-100, 100],
  temperatureKelvin: [2000, 50000],
  tint: [-100, 100],
  tintAbsolute: [-100, 100],
  vibrance: [-100, 100],
  saturation: [-100, 100],
} as const;

/** Validate untrusted tool results without echoing their contents. */
export function isColorChanges(value: unknown): value is ColorChanges {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (!entries.length) return false;
  for (const [key, parameter] of entries) {
    if (key === "resetWhiteBalance") {
      if (parameter !== true) return false;
    } else {
      if (!Object.prototype.hasOwnProperty.call(colorParameterRanges, key)) return false;
      const [min, max] = colorParameterRanges[key as keyof typeof colorParameterRanges];
      if (
        typeof parameter !== "number" ||
        !Number.isFinite(parameter) ||
        parameter < min ||
        parameter > max
      )
        return false;
    }
  }
  return !(
    ("temperature" in value || "tint" in value) &&
    ("temperatureKelvin" in value || "tintAbsolute" in value)
  );
}

/** Accumulate ordered calls, including resets followed by new white-balance edits. */
export function mergeColorChanges(previous: ColorChanges, changes: ColorChanges): ColorChanges {
  const next = { ...previous };
  if (changes.resetWhiteBalance) {
    delete next.temperature;
    delete next.tint;
    delete next.temperatureKelvin;
    delete next.tintAbsolute;
  }
  if (changes.temperature !== undefined || changes.tint !== undefined) {
    delete next.temperatureKelvin;
    delete next.tintAbsolute;
  }
  if (changes.temperatureKelvin !== undefined || changes.tintAbsolute !== undefined) {
    delete next.temperature;
    delete next.tint;
  }
  return { ...next, ...changes };
}

export type ColorParameters = {
  whiteBalance: "as-shot" | "custom";
  temperatureScale: "kelvin" | "relative";
  temperature: number | null;
  tint: number | null;
  saturation: number;
  vibrance: number;
  /** Preserve old relative RAW edits until the user changes white balance. */
  legacyWhiteBalance?: {
    temperature: number;
    tint: number;
    temperatureKelvin?: number;
    tintAbsolute?: number;
  };
};
