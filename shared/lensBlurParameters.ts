/** Depth-guided aperture blur, shared numerically with rawer-engine/lens_blur.rs. */
export const bokehShapes = ["circle", "bubble", "pentagon", "ring", "anamorphic"] as const;
export type BokehShape = (typeof bokehShapes)[number];
export type DepthPoint = { x: number; y: number };
export type DepthStroke = {
  mode: "focus" | "blur";
  size: number;
  feather: number;
  points: DepthPoint[];
};
export type DepthMap = { width: number; height: number; values: number[] };
export type LensBlurSettings = {
  enabled: boolean;
  amount: number;
  source: "radial" | "linear" | "map";
  centerX: number;
  centerY: number;
  angle: number;
  focusNear: number;
  focusFar: number;
  transition: number;
  shape: BokehShape;
  rotation: number;
  boost: number;
  threshold: number;
  catEye: number;
  invert: boolean;
  depthMap?: DepthMap;
  strokes: DepthStroke[];
};
export type LensBlurChanges = Partial<LensBlurSettings>;
export const lensBlurDefaults: LensBlurSettings = {
  enabled: false,
  amount: 35,
  source: "radial",
  centerX: 50,
  centerY: 50,
  angle: 0,
  focusNear: 0,
  focusFar: 20,
  transition: 35,
  shape: "circle",
  rotation: 0,
  boost: 0,
  threshold: 75,
  catEye: 0,
  invert: false,
  strokes: [],
};
export function resolveLensBlur(value?: LensBlurChanges): LensBlurSettings {
  return { ...lensBlurDefaults, ...value, strokes: value?.strokes ?? [] };
}
export function validateLensBlur(p: LensBlurSettings) {
  if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("无效的镜头模糊设置");
  const allowed = [...Object.keys(lensBlurDefaults), "depthMap"];
  if (Object.keys(p).some((key) => !allowed.includes(key))) throw new Error("不支持的镜头模糊参数");
  for (const key of ["enabled", "invert"] as const)
    if (typeof p[key] !== "boolean") throw new Error("镜头模糊开关必须为布尔值");
  for (const key of [
    "amount",
    "centerX",
    "centerY",
    "focusNear",
    "focusFar",
    "transition",
    "boost",
    "threshold",
    "catEye",
  ] as const)
    if (!Number.isFinite(p[key]) || p[key] < 0 || p[key] > 100)
      throw new Error(`镜头模糊 ${key} 必须在 0 到 100 之间`);
  for (const key of ["angle", "rotation"] as const)
    if (!Number.isFinite(p[key]) || p[key] < -180 || p[key] > 180)
      throw new Error("镜头模糊角度必须在 -180 到 180 之间");
  if (p.focusNear >= p.focusFar) throw new Error("近端焦点必须小于远端焦点");
  if (!["radial", "linear", "map"].includes(p.source) || !bokehShapes.includes(p.shape))
    throw new Error("无效的深度来源或散景形状");
  const map = p.depthMap;
  if (p.source === "map" && !map) throw new Error("请先导入深度图");
  if (
    map !== undefined &&
    (!map ||
      Object.keys(map).some((key) => !["width", "height", "values"].includes(key)) ||
      !Number.isInteger(map.width) ||
      !Number.isInteger(map.height) ||
      map.width < 1 ||
      map.height < 1 ||
      map.width > 256 ||
      map.height > 256 ||
      !Array.isArray(map.values) ||
      map.values.length !== map.width * map.height ||
      Array.from(map.values).some((v) => !Number.isFinite(v) || v < 0 || v > 1))
  )
    throw new Error("深度图必须是最多 256 × 256 的有效灰度数据");
  if (!Array.isArray(p.strokes) || p.strokes.length > 64)
    throw new Error("最多保留 64 笔深度修正，请先清除修正");
  for (const stroke of p.strokes) {
    if (
      !stroke ||
      Object.keys(stroke).some((key) => !["mode", "size", "feather", "points"].includes(key)) ||
      !["focus", "blur"].includes(stroke.mode) ||
      !Number.isFinite(stroke.size) ||
      stroke.size < 1 ||
      stroke.size > 100 ||
      !Number.isFinite(stroke.feather) ||
      stroke.feather < 0 ||
      stroke.feather > 100 ||
      !Array.isArray(stroke.points) ||
      !stroke.points.length ||
      stroke.points.length > 256 ||
      Array.from(stroke.points).some(
        (point) =>
          !point ||
          Object.keys(point).some((key) => !["x", "y"].includes(key)) ||
          !Number.isFinite(point.x) ||
          !Number.isFinite(point.y) ||
          point.x < 0 ||
          point.x > 1 ||
          point.y < 0 ||
          point.y > 1,
      )
    )
      throw new Error("无效的深度修正笔画");
  }
}

/** Validate dependent inputs as one edit, independent of the photo's latest values. */
export function isLensBlurChanges(value: unknown): value is LensBlurChanges {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Object.keys(value).length ||
    Object.values(value).some((v) => v === undefined)
  )
    return false;
  if ("focusNear" in value !== "focusFar" in value) return false;
  try {
    validateLensBlur({ ...resolveLensBlur(), ...value });
    return true;
  } catch {
    return false;
  }
}
