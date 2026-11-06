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
      const min = key === "radius" ? 0.5 : 0;
      const max = key === "radius" ? 3 : key === "sharpening" ? 150 : 100;
      if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max)
        throw new Error(`细节参数 ${key} 必须在 ${min} 到 ${max} 之间`);
    }
  }
}
export const sameDetails = (a?: DetailSettings, b?: DetailSettings) =>
  JSON.stringify(resolveDetails(a)) === JSON.stringify(resolveDetails(b));
export const hasDetailEdits = (p?: DetailSettings) => !sameDetails(p, undefined);
export const hasNoise = (p: DetailSettings) =>
  p.enabled && p.noiseEnabled && (p.luminanceNoise > 0 || p.colorNoise > 0);
export const hasSharpening = (p: DetailSettings) =>
  p.enabled && p.sharpeningEnabled && p.sharpening > 0;
export const hasActiveDetails = (p?: DetailSettings) =>
  Boolean(p && (hasNoise(p) || hasSharpening(p)));
const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
export const detailLuma = (c: readonly number[]) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
export function edgeMask(edge: number, masking: number) {
  if (!masking) return 1;
  const t = clamp((edge - masking * 0.0015) / 0.04);
  return t * t * (3 - 2 * t);
}
/** Edge-aware luma/chroma separation. Identical equations in Rust and GLSL. */
export function processDetailPixels(
  source: Float32Array,
  width: number,
  height: number,
  p: DetailSettings,
  scale = 1,
  maskOnly = false,
  alpha?: Uint8ClampedArray,
) {
  const index = (x: number, y: number) =>
    (clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)) * 3;
  const sample = (data: Float32Array, x: number, y: number, fallback: number) => {
    const x0 = Math.floor(x),
      y0 = Math.floor(y),
      fx = x - x0,
      fy = y - y0;
    const a = index(x0, y0),
      b = index(x0 + 1, y0),
      c = index(x0, y0 + 1),
      d = index(x0 + 1, y0 + 1);
    const positions = [a, b, c, d];
    const weights = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy].map(
      (w, i) => w * (alpha ? alpha[(positions[i] / 3) * 4 + 3] / 255 : 1),
    );
    const total = weights.reduce((sum, w) => sum + w, 0);
    return [0, 1, 2].map((k) =>
      total ? positions.reduce((sum, j, i) => sum + data[j + k] * weights[i], 0) / total : fallback,
    );
  };
  let denoised = source;
  if (hasNoise(p)) {
    denoised = new Float32Array(source.length);
    const sigmaY = 0.008 + p.luminanceNoise * 0.0012 * (1 - p.luminanceDetail * 0.0085);
    const sigmaC = 0.01 + p.colorNoise * 0.0015 * (1 - p.colorDetail * 0.008);
    const spatialC = 0.65 + p.smoothness * 0.02;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = index(x, y),
          center = Array.from(source.subarray(i, i + 3)),
          cy = detailLuma(center);
        let sumY = 0,
          weightY = 0,
          weightC = 0;
        const sumC = [0, 0, 0];
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const j = index(x + dx, y + dy);
            const opacity = alpha ? alpha[(j / 3) * 4 + 3] / 255 : 1;
            const c = Array.from(source.subarray(j, j + 3)),
              ny = detailLuma(c),
              deltaY = ny - cy;
            const chroma = c.map((v, k) => v - ny - (center[k] - cy));
            const dist = chroma.reduce((sum, v) => sum + v * v, 0);
            const space = dx * dx + dy * dy;
            const wy = opacity * Math.exp(-space / 2 - (deltaY * deltaY) / (2 * sigmaY * sigmaY));
            const wc =
              opacity *
              Math.exp(
                -space / (2 * spatialC * spatialC) -
                  (deltaY * deltaY) / 0.0288 -
                  dist / (2 * sigmaC * sigmaC),
              );
            sumY += ny * wy;
            weightY += wy;
            weightC += wc;
            for (let k = 0; k < 3; k++) sumC[k] += (c[k] - ny) * wc;
          }
        const average = weightY > 0 ? sumY / weightY : cy;
        const target =
          cy +
          (((average - cy) * p.luminanceNoise) / 100) *
            (1 - (p.luminanceContrast / 100) * clamp(Math.abs(average - cy) * 20));
        for (let k = 0; k < 3; k++) {
          const chroma = center[k] - cy;
          denoised[i + k] = clamp(
            target +
              chroma +
              (((weightC > 0 ? sumC[k] / weightC : chroma) - chroma) * p.colorNoise) / 100,
          );
        }
      }
  }
  if (!hasSharpening(p) && !maskOnly) return denoised;
  const output = new Float32Array(source.length);
  const radius = Math.max(0.5, p.radius * scale);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = index(x, y),
        c = Array.from(denoised.subarray(i, i + 3)),
        cy = detailLuma(c);
      const neighbor = (dx: number, dy: number) => detailLuma(sample(denoised, x + dx, y + dy, cy));
      const left = neighbor(-1, 0),
        right = neighbor(1, 0),
        up = neighbor(0, -1),
        down = neighbor(0, 1);
      const mask = edgeMask(Math.hypot(right - left, down - up) * 0.5, p.masking);
      let sum = 0,
        weights = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const w = Math.exp(-(dx * dx + dy * dy) / 2);
          sum += neighbor(dx * radius, dy * radius) * w;
          weights += w;
        }
      const high = cy - sum / weights;
      const fine = (cy - (left + right + up + down) / 4) * 1.5;
      const delta = clamp(
        ((((1 - p.detail / 100) * high + (p.detail / 100) * fine) * p.sharpening) / 100) *
          1.5 *
          mask,
        -0.15,
        0.15,
      );
      for (let k = 0; k < 3; k++) output[i + k] = maskOnly ? mask : clamp(c[k] + delta);
    }
  return output;
}
export function applyBitmapDetails(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  settings?: DetailSettings,
  scale = 1,
  maskOnly = false,
) {
  const p = resolveDetails(settings);
  if (!hasActiveDetails(p) && !maskOnly) return;
  const rgb = Float32Array.from(
    { length: width * height * 3 },
    (_, i) => pixels[Math.floor(i / 3) * 4 + (i % 3)] / 255,
  );
  const result = processDetailPixels(rgb, width, height, p, scale, maskOnly, pixels);
  for (let i = 0; i < result.length; i++) {
    const j = Math.floor(i / 3) * 4;
    if (pixels[j + 3]) pixels[j + (i % 3)] = result[i] * 255;
  }
}
