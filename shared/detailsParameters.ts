export const detailDefaults = Object.freeze({
  enabled: true,
  sharpeningEnabled: true,
  noiseEnabled: true,
  sharpening: 0,
  radius: 1,
  detail: 25,
  masking: 0,
  luminanceNoise: 0,
  luminanceDetail: 50,
  luminanceContrast: 0,
  colorNoise: 0,
  colorDetail: 50,
  smoothness: 50,
});
export type DetailSettings = {
  [K in keyof typeof detailDefaults]: (typeof detailDefaults)[K] extends boolean ? boolean : number;
};
export type DetailChanges = Partial<DetailSettings>;
export type DetailKey = Exclude<
  keyof DetailSettings,
  "enabled" | "sharpeningEnabled" | "noiseEnabled"
>;
export const detailKeys = Object.keys(detailDefaults) as (keyof DetailSettings)[];
export const detailLimits = {
  sharpening: [0, 150],
  radius: [0.5, 3],
  detail: [0, 100],
  masking: [0, 100],
  luminanceNoise: [0, 100],
  luminanceDetail: [0, 100],
  luminanceContrast: [0, 100],
  colorNoise: [0, 100],
  colorDetail: [0, 100],
  smoothness: [0, 100],
} as const satisfies Record<DetailKey, readonly [number, number]>;
export const resolveDetails = (value?: DetailSettings): DetailSettings => ({
  ...detailDefaults,
  ...value,
});
export function validateDetails(value: DetailSettings) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !detailKeys.includes(key as keyof DetailSettings))
  )
    throw new Error("无效的细节参数");
  for (const key of detailKeys) {
    if (typeof detailDefaults[key] === "boolean") {
      if (typeof value[key] !== "boolean") throw new Error("细节启用状态必须是布尔值");
    } else {
      const n = value[key];
      const [min, max] = detailLimits[key as DetailKey];
      if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max)
        throw new Error(`细节参数 ${key} 必须在 ${min} 到 ${max} 之间`);
    }
  }
}

export function isDetailChanges(value: unknown): value is DetailChanges {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Object.keys(value).length ||
    Object.values(value).some((v) => v === undefined)
  )
    return false;
  try {
    validateDetails({ ...resolveDetails(), ...value });
    return true;
  } catch {
    return false;
  }
}
