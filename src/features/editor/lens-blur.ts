/** Depth-guided aperture blur, shared numerically with rawer-engine/lens_blur.rs. */
export const bokehShapes = ["circle", "bubble", "pentagon", "ring", "anamorphic"] as const;
export type BokehShape = (typeof bokehShapes)[number];
export type LensBlurTool = "point" | "focus" | "blur";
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
export function lensBlurSamplingHalo(
  p: LensBlurSettings | undefined,
  width: number,
  height: number,
) {
  return hasActiveLensBlur(p)
    ? Math.ceil(((Math.min(width, height) * 0.025 * p!.amount) / 100) * 1.4) + 2
    : 0;
}
export const hasActiveLensBlur = (p?: LensBlurSettings) => Boolean(p?.enabled && p.amount > 0);
export const hasLensBlurEdits = (p?: LensBlurSettings) =>
  Boolean(
    p &&
    (p.enabled ||
      p.depthMap ||
      p.strokes.length ||
      Object.keys(lensBlurDefaults).some(
        (key) => key !== "strokes" && Reflect.get(p, key) !== Reflect.get(lensBlurDefaults, key),
      )),
  );
export const sameLensBlur = (a?: LensBlurSettings, b?: LensBlurSettings) =>
  JSON.stringify(resolveLensBlur(a)) === JSON.stringify(resolveLensBlur(b));
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / Math.max(1e-6, b - a));
  return t * t * (3 - 2 * t);
};
export function sampleDepth(
  map: { width: number; height: number; values: ArrayLike<number> },
  x: number,
  y: number,
) {
  const px = Math.max(0, Math.min(map.width - 1, x * map.width - 0.5));
  const py = Math.max(0, Math.min(map.height - 1, y * map.height - 0.5));
  const ix = Math.floor(px),
    iy = Math.floor(py),
    fx = px - ix,
    fy = py - iy;
  const nx = Math.min(ix + 1, map.width - 1),
    ny = Math.min(iy + 1, map.height - 1);
  return (
    (map.values[iy * map.width + ix] * (1 - fx) + map.values[iy * map.width + nx] * fx) * (1 - fy) +
    (map.values[ny * map.width + ix] * (1 - fx) + map.values[ny * map.width + nx] * fx) * fy
  );
}
export function lensDepth(p: LensBlurSettings, x: number, y: number, aspect = 1) {
  let depth: number;
  if (p.source === "map" && p.depthMap) depth = sampleDepth(p.depthMap, x, y);
  else {
    const dx = (x - p.centerX / 100) * Math.max(1, aspect);
    const dy = (y - p.centerY / 100) * Math.max(1, 1 / aspect);
    const a = (p.angle * Math.PI) / 180;
    depth =
      p.source === "linear"
        ? clamp(0.5 + dx * Math.sin(a) - dy * Math.cos(a))
        : clamp(Math.hypot(dx, dy) * 2);
  }
  return p.invert ? 1 - depth : depth;
}
export type DepthGrid = { width: number; height: number; values: Float32Array };
/** Rasterize only newly appended segments into the current stroke's union mask. */
export function paintDepthStroke(
  mask: Float32Array,
  width: number,
  height: number,
  stroke: DepthStroke,
  aspect: number,
  fromPoint = 0,
) {
  const sx = Math.max(1, aspect),
    sy = Math.max(1, 1 / aspect),
    radius = stroke.size / 200;
  for (let index = fromPoint; index < stroke.points.length; index++) {
    const point = stroke.points[index],
      previous = stroke.points[Math.max(0, index - 1)];
    const dx = (point.x - previous.x) * sx,
      dy = (point.y - previous.y) * sy;
    const lengthSquared = dx * dx + dy * dy;
    const x0 = Math.max(0, Math.floor((Math.min(point.x, previous.x) - radius / sx) * width));
    const x1 = Math.min(
      width - 1,
      Math.ceil((Math.max(point.x, previous.x) + radius / sx) * width),
    );
    const y0 = Math.max(0, Math.floor((Math.min(point.y, previous.y) - radius / sy) * height));
    const y1 = Math.min(
      height - 1,
      Math.ceil((Math.max(point.y, previous.y) + radius / sy) * height),
    );
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const vx = ((x + 0.5) / width - previous.x) * sx,
          vy = ((y + 0.5) / height - previous.y) * sy;
        const t = lengthSquared > 0 ? clamp((vx * dx + vy * dy) / lengthSquared) : 0;
        const distance = Math.hypot(vx - dx * t, vy - dy * t) / radius;
        mask[y * width + x] = Math.max(
          mask[y * width + x],
          1 - smooth(1 - stroke.feather / 100, 1, distance),
        );
      }
  }
}
/** Blur stays on the pixel's side of focus, including through the feather. */
export function refineDepth(
  depth: number,
  coverage: number,
  mode: DepthStroke["mode"],
  focusNear: number,
  focusFar: number,
) {
  const near = focusNear / 100,
    far = focusFar / 100;
  if (mode === "focus") return depth + ((near + far) / 2 - depth) * coverage;
  // No out-of-focus depth exists when the entire range is selected.
  if (near === 0 && far === 1) return depth;
  const target = near === 0 ? 1 : far === 1 ? 0 : depth < (near + far) / 2 ? 0 : 1;
  return depth + (target - depth) * coverage;
}
function blendDepthStroke(
  values: Float32Array,
  mask: Float32Array,
  stroke: DepthStroke,
  p: LensBlurSettings,
) {
  for (let i = 0; i < values.length; i++) {
    if (mask[i] > 0)
      values[i] = refineDepth(values[i], mask[i], stroke.mode, p.focusNear, p.focusFar);
  }
}
export function buildDepthGrid(p: LensBlurSettings, aspect = 1): DepthGrid {
  const width = Math.max(1, Math.round(256 * Math.min(1, aspect)));
  const height = Math.max(1, Math.round(256 * Math.min(1, 1 / aspect)));
  const values = Float32Array.from({ length: width * height }, (_, i) =>
    lensDepth(p, ((i % width) + 0.5) / width, (Math.floor(i / width) + 0.5) / height, aspect),
  );
  for (const stroke of p.strokes) {
    const mask = new Float32Array(width * height);
    paintDepthStroke(mask, width, height, stroke, aspect);
    blendDepthStroke(values, mask, stroke, p);
  }
  return { width, height, values };
}
/** Preview snapshots are immutable. Reuse completed strokes and extend only the last mask. */
export class LensDepthCache {
  private config: unknown[] = [];
  private prefix: DepthStroke[] = [];
  private base?: DepthGrid;
  private mask?: Float32Array;
  private tail?: DepthStroke;
  private points: DepthPoint[] = [];
  private strokes?: DepthStroke[];
  private result?: DepthGrid;
  matches(p: LensBlurSettings, aspect: number) {
    const config = this.configuration(p, aspect);
    return config.length === this.config.length && config.every((v, i) => v === this.config[i]);
  }
  private configuration(p: LensBlurSettings, aspect: number): unknown[] {
    return [
      aspect,
      p.source,
      p.centerX,
      p.centerY,
      p.angle,
      p.invert,
      p.focusNear,
      p.focusFar,
      p.depthMap,
    ];
  }
  read(p: LensBlurSettings, aspect = 1): DepthGrid {
    const compatible = this.matches(p, aspect);
    if (compatible && p.strokes === this.strokes && this.result) return this.result;
    const prefix = p.strokes.slice(0, -1);
    const reuseBase =
      compatible &&
      this.base &&
      prefix.length === this.prefix.length &&
      prefix.every((v, i) => v === this.prefix[i]);
    const extendBase =
      compatible &&
      this.result &&
      prefix.length === this.strokes?.length &&
      prefix.every((v, i) => v === this.strokes![i]);
    if (!reuseBase) {
      this.config = this.configuration(p, aspect);
      this.prefix = prefix;
      this.base = extendBase ? this.result! : buildDepthGrid({ ...p, strokes: prefix }, aspect);
      this.mask = new Float32Array(this.base.values.length);
      this.tail = undefined;
      this.points = [];
    }
    const base = this.base!,
      tail = p.strokes[p.strokes.length - 1];
    let result = base;
    if (tail) {
      const append =
        this.tail &&
        tail.mode === this.tail.mode &&
        tail.size === this.tail.size &&
        tail.feather === this.tail.feather &&
        tail.points.length >= this.points.length &&
        this.points.every((point, i) => point === tail.points[i]);
      if (!append) this.mask!.fill(0);
      paintDepthStroke(
        this.mask!,
        base.width,
        base.height,
        tail,
        aspect,
        append ? this.points.length : 0,
      );
      result = { ...base, values: base.values.slice() };
      blendDepthStroke(result.values, this.mask!, tail, p);
      this.points = tail.points.slice();
    } else {
      this.mask!.fill(0);
      this.points = [];
    }
    this.tail = tail;
    this.strokes = p.strokes;
    this.result = result;
    return result;
  }
}
// Share a small preview cache between the GPU, overlay and histogram. Export is stateless.
const previewDepthCaches: LensDepthCache[] = [];
export function previewDepthGrid(p: LensBlurSettings, aspect = 1) {
  let cache = previewDepthCaches.find((entry) => entry.matches(p, aspect));
  if (!cache) {
    cache = new LensDepthCache();
    previewDepthCaches.unshift(cache);
    if (previewDepthCaches.length > 4) previewDepthCaches.pop();
  }
  return cache.read(p, aspect);
}
export function defocus(depth: number, p: LensBlurSettings) {
  const distance = Math.max(p.focusNear / 100 - depth, depth - p.focusFar / 100, 0);
  return smooth(0, Math.max(0.01, p.transition / 100), distance);
}
export function focusLensBlur(p: LensBlurSettings, point: DepthPoint, aspect = 1): LensBlurChanges {
  if (p.source === "radial")
    return {
      centerX: point.x * 100,
      centerY: point.y * 100,
      focusNear: p.invert ? 80 : 0,
      focusFar: p.invert ? 100 : 20,
    };
  const depth = sampleDepth(buildDepthGrid(p, aspect), point.x, point.y) * 100;
  const width = p.focusFar - p.focusNear;
  const near = Math.max(0, Math.min(100 - width, depth - width / 2));
  return { focusNear: near, focusFar: near + width };
}
export function apertureSamples(p: LensBlurSettings) {
  return Array.from({ length: 48 }, (_, i) => {
    const u = (i + 0.5) / 48,
      a = i * 2.399963229728653;
    let r = Math.sqrt(
      p.shape === "ring" ? 0.72 + u * 0.28 : p.shape === "bubble" ? 0.45 + u * 0.55 : u,
    );
    if (p.shape === "pentagon") {
      const sector =
        (((a % ((Math.PI * 2) / 5)) + (Math.PI * 2) / 5) % ((Math.PI * 2) / 5)) - Math.PI / 5;
      r *= Math.cos(Math.PI / 5) / Math.cos(sector);
    }
    const x = Math.cos(a) * r * (p.shape === "anamorphic" ? 1.4 : 1),
      y = Math.sin(a) * r * (p.shape === "anamorphic" ? 0.714285714 : 1);
    const rotation = (p.rotation * Math.PI) / 180;
    return {
      x: x * Math.cos(rotation) - y * Math.sin(rotation),
      y: x * Math.sin(rotation) + y * Math.cos(rotation),
      weight: p.shape === "bubble" ? 0.35 + u * u * 1.65 : 1,
    };
  });
}
const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encode = (v: number) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055;
const linearTable = Float32Array.from({ length: 256 }, (_, i) => decode(i / 255));
/** Alpha-aware gather; nearer depth samples are rejected to reduce subject bleed. */
export function applyBitmapLensBlur(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  value?: LensBlurSettings,
  geometry: { origin?: [number, number]; fullSize?: [number, number] } = {},
) {
  if (!hasActiveLensBlur(value)) return;
  const p = resolveLensBlur(value);
  const [fw, fh] = geometry.fullSize ?? [width, height],
    [ox, oy] = geometry.origin ?? [0, 0];
  const grid = buildDepthGrid(p, fw / fh);
  const depths = Float32Array.from({ length: width * height }, (_, i) =>
    sampleDepth(grid, ((i % width) + ox + 0.5) / fw, (Math.floor(i / width) + oy + 0.5) / fh),
  );
  const source = Float32Array.from(pixels, (v, i) => (i % 4 === 3 ? v / 255 : linearTable[v]));
  if (p.boost > 0)
    for (let i = 0; i < source.length; i += 4) {
      const luma = source[i] * 0.2126 + source[i + 1] * 0.7152 + source[i + 2] * 0.0722;
      const gain = 1 + (p.boost / 100) * 2 * smooth(p.threshold / 100, 1, encode(luma));
      source[i] *= gain;
      source[i + 1] *= gain;
      source[i + 2] *= gain;
    }
  const kernel = apertureSamples(p),
    maxRadius = (Math.min(fw, fh) * 0.025 * p.amount) / 100;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const index = y * width + x,
        offset = index * 4,
        radius = maxRadius * defocus(depths[index], p);
      if (radius < 0.35 || !pixels[offset + 3]) continue;
      const nx = (x + ox + 0.5) / fw - 0.5,
        ny = (y + oy + 0.5) / fh - 0.5;
      const phi = Math.atan2(ny, nx),
        cos = Math.cos(phi),
        sin = Math.sin(phi);
      const squeeze = 1 - (p.catEye / 100) * Math.min(1, Math.hypot(nx, ny) * 1.414213562) * 0.65;
      let red = 0,
        green = 0,
        blue = 0,
        total = 0;
      for (const tap of kernel) {
        const radial = (tap.x * cos + tap.y * sin) * squeeze,
          tangent = -tap.x * sin + tap.y * cos;
        const px = Math.max(0, Math.min(width - 1, x + (radial * cos - tangent * sin) * radius));
        const py = Math.max(0, Math.min(height - 1, y + (radial * sin + tangent * cos) * radius));
        const ix = Math.floor(px),
          iy = Math.floor(py),
          fx = px - ix,
          fy = py - iy;
        for (let j = 0; j < 4; j++) {
          const xx = Math.min(width - 1, ix + (j % 2)),
            yy = Math.min(height - 1, iy + Math.floor(j / 2));
          const at = yy * width + xx,
            si = at * 4;
          const protection = 1 - smooth(0.02, 0.12, depths[index] - depths[at]);
          const weight =
            (j % 2 ? fx : 1 - fx) *
            (j >= 2 ? fy : 1 - fy) *
            tap.weight *
            source[si + 3] *
            protection;
          red += source[si] * weight;
          green += source[si + 1] * weight;
          blue += source[si + 2] * weight;
          total += weight;
        }
      }
      if (total > 1e-6) {
        pixels[offset] = encode(red / total) * 255;
        pixels[offset + 1] = encode(green / total) * 255;
        pixels[offset + 2] = encode(blue / total) * 255;
      }
    }
}
