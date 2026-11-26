/** Calibrated radial model. Coefficients operate on diagonal-normalized radius. */
export type LensProfile = {
  name: string;
  make: string;
  model: string;
  distortion: [number, number, number];
  vignette: [number, number, number];
  aberration: [number, number];
};
export const opticsDefaults = Object.freeze({
  enabled: true,
  removeAberration: false,
  profileEnabled: false,
  distortionAmount: 100,
  vignetteAmount: 100,
  distortion: 0,
  vignette: 0,
  midpoint: 50,
  red: 0,
  blue: 0,
  constrainCrop: true,
  purpleAmount: 0,
  purpleHue: 275,
  purpleRange: 30,
  greenAmount: 0,
  greenHue: 120,
  greenRange: 30,
});
export type OpticsSettings = {
  [K in keyof typeof opticsDefaults]: (typeof opticsDefaults)[K] extends boolean ? boolean : number;
} & { profile?: LensProfile };
export type OpticsChanges = Partial<OpticsSettings>;
export type OpticsKey = Exclude<
  keyof OpticsSettings,
  "enabled" | "removeAberration" | "profileEnabled" | "constrainCrop" | "profile"
>;
export const opticsLimits: Record<OpticsKey, [number, number]> = {
  distortionAmount: [0, 200],
  vignetteAmount: [0, 200],
  distortion: [-100, 100],
  vignette: [-100, 100],
  midpoint: [0, 100],
  red: [-100, 100],
  blue: [-100, 100],
  purpleAmount: [0, 100],
  purpleHue: [180, 360],
  purpleRange: [10, 90],
  greenAmount: [0, 100],
  greenHue: [30, 180],
  greenRange: [10, 90],
};
export const resolveOptics = (p?: OpticsChanges): OpticsSettings => ({ ...opticsDefaults, ...p });
export function validateLensProfile(p: LensProfile) {
  const keys = ["name", "make", "model", "distortion", "vignette", "aberration"];
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.keys(p).some((k) => !keys.includes(k))
  )
    throw new Error("无效的镜头配置");
  for (const key of ["name", "make", "model"] as const)
    if (typeof p[key] !== "string" || !p[key].trim() || p[key].length > 160)
      throw new Error("镜头配置缺少名称、厂商或型号");
  for (const [key, length, max] of [
    ["distortion", 3, 0.5],
    ["vignette", 3, 2],
    ["aberration", 2, 0.01],
  ] as const)
    if (
      !Array.isArray(p[key]) ||
      p[key].length !== length ||
      p[key].some((v) => typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > max)
    )
      throw new Error("镜头配置包含无效的校正系数");
}
export function validateOptics(p: OpticsSettings) {
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.keys(p).some(
      (k) => k !== "profile" && !Object.prototype.hasOwnProperty.call(opticsDefaults, k),
    )
  )
    throw new Error("无效的光学参数");
  for (const key of Object.keys(opticsDefaults) as (keyof typeof opticsDefaults)[]) {
    if (typeof opticsDefaults[key] === "boolean") {
      if (typeof p[key] !== "boolean") throw new Error("光学启用状态必须是布尔值");
    } else {
      const [min, max] = opticsLimits[key as OpticsKey];
      if (typeof p[key] !== "number" || !Number.isFinite(p[key]) || p[key] < min || p[key] > max)
        throw new Error(`光学参数 ${key} 必须在 ${min} 到 ${max} 之间`);
    }
  }
  if (p.profile !== undefined) validateLensProfile(p.profile);
  if (p.profileEnabled && !p.profile) throw new Error("请先选择镜头配置");
}

/** Enabling profile correction requires a verified profile in the same tool call. */
export function isOpticsChanges(value: unknown): value is OpticsChanges {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Object.keys(value).length ||
    Object.values(value).some((v) => v === undefined)
  )
    return false;
  try {
    validateOptics({ ...resolveOptics(), ...value });
    return true;
  } catch {
    return false;
  }
}
