import type { PhotoMetadata } from "./photo-metadata";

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
export const sameOptics = (a?: OpticsSettings, b?: OpticsSettings) => {
  const x = resolveOptics(a),
    y = resolveOptics(b);
  return (
    Object.keys(opticsDefaults).every((k) => Reflect.get(x, k) === Reflect.get(y, k)) &&
    (x.profile === y.profile ||
      Boolean(
        x.profile &&
        y.profile &&
        x.profile.name === y.profile.name &&
        x.profile.make === y.profile.make &&
        x.profile.model === y.profile.model &&
        (["distortion", "vignette", "aberration"] as const).every((key) =>
          x.profile![key].every((v, i) => v === y.profile![key][i]),
        ),
      ))
  );
};
export const hasOpticsEdits = (p?: OpticsSettings) => !sameOptics(p, undefined);
export const hasActiveOptics = (p?: OpticsSettings) =>
  Boolean(
    p?.enabled &&
    (p.removeAberration ||
      p.profileEnabled ||
      p.distortion ||
      p.vignette ||
      p.red ||
      p.blue ||
      p.purpleAmount ||
      p.greenAmount),
  );
export const hasOpticsGeometry = (p?: OpticsSettings) =>
  Boolean(
    p?.enabled &&
    (p.distortion ||
      p.red ||
      p.blue ||
      p.removeAberration ||
      (p.profileEnabled &&
        p.profile &&
        [...p.profile.distortion, ...p.profile.aberration].some(Boolean))),
  );
const normalize = (s?: string) => s?.trim().toLocaleLowerCase().replace(/\s+/g, " ");
export const matchesLens = (p: LensProfile, metadata?: PhotoMetadata) =>
  Boolean(
    metadata?.lensModel &&
    normalize(p.model) === normalize(metadata.lensModel) &&
    (!metadata.make || normalize(p.make) === normalize(metadata.make)),
  );

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function sampleOpticsChannel(
  source: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  channel: number,
) {
  x = clamp(x, 0, w - 1);
  y = clamp(y, 0, h - 1);
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy;
  const a = (iy * w + ix) * 3 + channel,
    b = (iy * w + Math.min(w - 1, ix + 1)) * 3 + channel;
  const c = (Math.min(h - 1, iy + 1) * w + ix) * 3 + channel,
    d = (Math.min(h - 1, iy + 1) * w + Math.min(w - 1, ix + 1)) * 3 + channel;
  return (
    (source[a] * (1 - fx) + source[b] * fx) * (1 - fy) +
    (source[c] * (1 - fx) + source[d] * fx) * fy
  );
}
/** Conservative image-based lateral CA estimate; insufficient evidence returns identity. */
export function estimateAberration(source: Float32Array, w: number, h: number): [number, number] {
  const step = Math.max(1, Math.max(w, h) / 96),
    delta = Math.max(1, Math.max(w, h) / 512);
  const points: { x: number; y: number; dx: number; dy: number; target: number }[] = [];
  const feature = (x: number, y: number, dx: number, dy: number, c: number) => {
    const a = sampleOpticsChannel(source, w, h, x - dx, y - dy, c),
      b = sampleOpticsChannel(source, w, h, x + dx, y + dy, c);
    return (
      (sampleOpticsChannel(source, w, h, x, y, c) - (a + b) / 2) / Math.max(0.01, Math.abs(b - a))
    );
  };
  for (let y = delta * 2; y < h - delta * 2; y += step)
    for (let x = delta * 2; x < w - delta * 2; x += step) {
      if (Math.hypot((2 * x) / w - 1, (2 * y) / h - 1) < 0.35) continue;
      const gx = Math.abs(
        sampleOpticsChannel(source, w, h, x + delta, y, 1) -
          sampleOpticsChannel(source, w, h, x - delta, y, 1),
      );
      const gy = Math.abs(
        sampleOpticsChannel(source, w, h, x, y + delta, 1) -
          sampleOpticsChannel(source, w, h, x, y - delta, 1),
      );
      if (Math.max(gx, gy) < 0.06) continue;
      const dx = gx >= gy ? delta : 0,
        dy = gx >= gy ? 0 : delta;
      points.push({ x, y, dx, dy, target: feature(x, y, dx, dy, 1) });
    }
  if (points.length < 24) return [0, 0];
  return [0, 2].map((c) => {
    const cost = (scale: number) =>
      points.reduce((sum, p) => {
        const x = (p.x + 0.5 - w / 2) * (1 + scale) + w / 2 - 0.5;
        const y = (p.y + 0.5 - h / 2) * (1 + scale) + h / 2 - 0.5;
        return (
          sum +
          Math.min(0.5, (feature(x, y, p.dx * (1 + scale), p.dy * (1 + scale), c) - p.target) ** 2)
        );
      }, 0);
    const baseline = cost(0);
    let best = baseline,
      result = 0;
    for (let i = -10; i <= 10; i++) {
      const v = i * 0.0005,
        score = cost(v);
      if (score < best) {
        best = score;
        result = v;
      }
    }
    return best < baseline * 0.95 ? result : 0;
  }) as [number, number];
}
export function opticsCoefficients(p: OpticsSettings, auto: [number, number] = [0, 0]) {
  const profile = p.profileEnabled ? p.profile : undefined;
  const d = profile?.distortion ?? [0, 0, 0],
    v = profile?.vignette ?? [0, 0, 0];
  const k = d.map((n, i) => (n * p.distortionAmount) / 100 - (i === 0 ? p.distortion * 0.003 : 0));
  const ca = [p.red * 0.00005, p.blue * 0.00005].map(
    // A confident image estimate replaces calibration, never double-corrects it.
    (n, i) => n + (p.removeAberration && auto[i] !== 0 ? auto[i] : (profile?.aberration[i] ?? 0)),
  );
  const zoom = p.constrainCrop
    ? (1 + k.reduce((s, n) => s + Math.max(0, n), 0)) * (1 + Math.max(0, ...ca))
    : 1;
  return { k, v: v.map((n) => (n * p.vignetteAmount) / 100), ca, zoom };
}
export function opticsPosition(
  x: number,
  y: number,
  w: number,
  h: number,
  c: ReturnType<typeof opticsCoefficients>,
  channel = 1,
) {
  const nx = ((2 * (x + 0.5)) / w - 1) / c.zoom,
    ny = ((2 * (y + 0.5)) / h - 1) / c.zoom;
  const r2 = (nx * nx + ny * ny) / 2;
  const scale =
    clamp(1 + r2 * (c.k[0] + r2 * (c.k[1] + r2 * c.k[2])), 0.1, 4) *
    (1 + (channel === 0 ? c.ca[0] : channel === 2 ? c.ca[1] : 0));
  return [((nx * scale + 1) * w) / 2 - 0.5, ((ny * scale + 1) * h) / 2 - 0.5, r2];
}
/** Conservative full-image displacement bound for original-size crop sampling. */
export function opticsSamplingHalo(
  p: OpticsSettings | undefined,
  width: number,
  height: number,
  auto?: [number, number],
) {
  if (!hasActiveOptics(p)) return 0;
  const settings = resolveOptics(p);
  // Until the overview has estimated CA, cover both search extrema and profile fallback.
  const candidates: [number, number][] = auto
    ? [auto]
    : settings.removeAberration
      ? [-0.005, 0, 0.005].flatMap((red) =>
          [-0.005, 0, 0.005].map((blue) => [red, blue] as [number, number]),
        )
      : [[0, 0]];
  return Math.max(
    ...candidates.map((estimate) => {
      const c = opticsCoefficients(settings, estimate);
      const lo = Math.max(0.1, 1 + c.k.reduce((sum, k) => sum + Math.min(0, k), 0));
      const hi = Math.min(4, 1 + c.k.reduce((sum, k) => sum + Math.max(0, k), 0));
      const ca = Math.max(...c.ca.map(Math.abs));
      return (
        Math.ceil(
          (Math.max(
            Math.abs((lo * (1 - ca)) / c.zoom - 1),
            Math.abs((hi * (1 + ca)) / c.zoom - 1),
          ) *
            Math.max(width, height)) /
            2,
        ) + 2
      );
    }),
  );
}
export function opticsGain(
  r2: number,
  p: OpticsSettings,
  c: ReturnType<typeof opticsCoefficients>,
) {
  const edge = smooth(p.midpoint * 0.009, 1, r2);
  return 2 ** clamp(r2 * (c.v[0] + r2 * (c.v[1] + r2 * c.v[2])) + p.vignette * 0.02 * edge, -4, 4);
}
export function defringe(c: number[], edge: number, p: OpticsSettings) {
  const hi = Math.max(...c),
    lo = Math.min(...c),
    d = hi - lo;
  if (d < 1e-7 || !edge || (!p.purpleAmount && !p.greenAmount)) return c;
  let hue =
    (hi === c[0]
      ? (c[1] - c[2]) / d
      : hi === c[1]
        ? (c[2] - c[0]) / d + 2
        : (c[0] - c[1]) / d + 4) * 60;
  hue = (hue + 360) % 360;
  const weight = (center: number, range: number) => {
    const diff = Math.abs(hue - center);
    return 1 - smooth(range * 0.5, range, Math.min(diff, 360 - diff));
  };
  const strength =
    (Math.max(
      weight(p.purpleHue, p.purpleRange) * p.purpleAmount,
      weight(p.greenHue, p.greenRange) * p.greenAmount,
    ) /
      100) *
    edge;
  const luma = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  return c.map((v) => v + (luma - v) * strength);
}
/** RGBA bitmap optics in linear light, before tone/color/detail/effect processing. */
export function applyBitmapOptics(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  settings?: OpticsSettings,
  geometry: {
    origin?: [number, number];
    fullSize?: [number, number];
    aberration?: [number, number];
  } = {},
) {
  if (!hasActiveOptics(settings)) return;
  const p = resolveOptics(settings),
    input = pixels.slice();
  const outsideAlpha = input.some((v, i) => i % 4 === 3 && v !== 255) ? 0 : 255;
  const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const encode = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const rgb = Float32Array.from({ length: w * h * 3 }, (_, i) =>
    decode(input[Math.floor(i / 3) * 4 + (i % 3)] / 255),
  );
  const auto =
    geometry.aberration ??
    (p.removeAberration ? estimateAberration(rgb, w, h) : ([0, 0] as [number, number]));
  const coeff = opticsCoefficients(p, auto);
  const [ox, oy] = geometry.origin ?? [0, 0],
    [fw, fh] = geometry.fullSize ?? [w, h];
  // Premultiplied interpolation prevents hidden transparent RGB bleeding into edges.
  const sample = (x: number, y: number, channel: number) => {
    x = clamp(x, 0, w - 1);
    y = clamp(y, 0, h - 1);
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy;
    let value = 0,
      opacity = 0;
    for (let dy = 0; dy <= 1; dy++)
      for (let dx = 0; dx <= 1; dx++) {
        const i = Math.min(h - 1, iy + dy) * w + Math.min(w - 1, ix + dx);
        const weight = ((dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * input[i * 4 + 3]) / 255;
        opacity += weight;
        if (channel !== 3) value += rgb[i * 3 + channel] * weight;
      }
    return channel === 3 ? opacity : opacity ? value / opacity : 0;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [sxFull, syFull, r2] = opticsPosition(x + ox, y + oy, fw, fh, coeff);
      const sx = sxFull - ox,
        sy = syFull - oy;
      if (sxFull < -0.5 || syFull < -0.5 || sxFull > fw - 0.5 || syFull > fh - 0.5) {
        pixels.set([0, 0, 0, outsideAlpha], i);
        continue;
      }
      const gain = opticsGain(r2, p, coeff);
      let c = [0, 1, 2].map((channel) => {
        const q = opticsPosition(x + ox, y + oy, fw, fh, coeff, channel);
        return encode(clamp(sample(q[0] - ox, q[1] - oy, channel) * gain)) / 255;
      });
      const edge = clamp(
        (Math.abs(sample(sx + 1, sy, 1) - sample(sx - 1, sy, 1)) +
          Math.abs(sample(sx, sy + 1, 1) - sample(sx, sy - 1, 1))) *
          2,
      );
      c = defringe(c, edge, p);
      for (let k = 0; k < 3; k++) pixels[i + k] = c[k] * 255;
      pixels[i + 3] = sample(sx, sy, 3) * 255;
    }
  return auto;
}
