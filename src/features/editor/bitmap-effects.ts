import type { DetailRenderOptions } from "./raw-preview-renderer";
import type { PhotoAdjustments } from "@/features/projects/types";

export const hasEffects = (p?: PhotoAdjustments) =>
  Boolean(p?.texture || p?.clarity || p?.dehaze || p?.vignette || p?.grain);
const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};

// Integer hash shared with Rust/GLSL. Image coordinates keep grain stable across edits.
function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 65535) / 65535 - 0.5;
}
function noise(x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = smooth(x - ix),
    fy = smooth(y - iy);
  const a = hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx;
  const b = hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx;
  return a * (1 - fy) + b * fy;
}

/** Display-referred effects, also implemented by rawer-engine CPU/GPU.
 * Spatial radii and grain are relative to the shorter edge, not preview size.
 */
export function applyBitmapEffects(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  p: PhotoAdjustments,
  geometry: DetailRenderOptions = {},
) {
  if (!hasEffects(p)) return;
  const {
    texture = 0,
    clarity = 0,
    dehaze = 0,
    vignette = 0,
    grain = 0,
    grainSize = 25,
    grainRoughness = 50,
  } = p;
  const [fullWidth, fullHeight] = geometry.fullSize ?? [width, height];
  const [originX, originY] = geometry.origin ?? [0, 0];
  const short = Math.min(fullWidth, fullHeight);
  const radii = [Math.max(1, Math.round(short * 0.002)), Math.max(1, Math.round(short * 0.02))];
  const luma = texture || clarity ? new Float32Array(width * height) : undefined;
  if (luma)
    for (let i = 0; i < luma.length; i++) {
      const j = i * 4;
      luma[i] = (0.2126 * pixels[j] + 0.7152 * pixels[j + 1] + 0.0722 * pixels[j + 2]) / 255;
    }
  const average = (x: number, y: number, radius: number) => {
    let sum = 0,
      weight = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const i =
          clamp(y + dy * radius, 0, height - 1) * width + clamp(x + dx * radius, 0, width - 1);
        const alpha = pixels[i * 4 + 3];
        sum += luma![i] * alpha;
        weight += alpha;
      }
    return weight ? sum / weight : 0;
  };
  const transmission = 2 ** (-dehaze * 0.006);
  const cell = 0.65 + grainSize * 0.0335;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!pixels[i + 3]) continue;
      const baseY = luma?.[y * width + x] ?? 0;
      const detail = clamp(
        (texture ? (texture / 100) * (baseY - average(x, y, radii[0])) : 0) +
          (clarity
            ? (clarity / 100) * (baseY - average(x, y, radii[1])) * (4 * baseY * (1 - baseY))
            : 0),
        -0.25,
        0.25,
      );
      const nx = (2 * (x + originX + 0.5)) / fullWidth - 1,
        ny = (2 * (y + originY + 0.5)) / fullHeight - 1;
      const edge = smooth((nx * nx + ny * ny - 0.15) / 1.25);
      const amount = (vignette / 100) * edge;
      const rgb = [0, 1, 2].map((c) => {
        let value = clamp(pixels[i + c] / 255 + detail);
        if (dehaze) value = clamp((value - 0.8 * (1 - transmission)) / transmission);
        if (amount < 0) value *= 2 ** (amount * 1.5);
        else if (amount > 0) value += (1 - value) * amount * 0.65;
        return value;
      });
      let speckle = 0;
      if (grain) {
        const gx = ((x + originX + 0.5) * 1000) / short / cell,
          gy = ((y + originY + 0.5) * 1000) / short / cell;
        const rough = grainRoughness / 100;
        const n = noise(gx, gy) * (1 - rough * 0.5) + noise(gx * 2 + 19, gy * 2 + 7) * rough * 0.5;
        const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
        speckle =
          ((n * grain) / 100) *
          0.12 *
          (0.25 + 0.75 * Math.sqrt(Math.max(0, 4 * luminance * (1 - luminance))));
      }
      for (let c = 0; c < 3; c++) pixels[i + c] = clamp(rgb[c] + speckle) * 255;
    }
}
