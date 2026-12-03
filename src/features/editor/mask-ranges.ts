import type { DepthMap } from "@rawer/shared";
import type { Point } from "./canvas-viewport";
import { samplePixel } from "./histogram";
import { encodeMaskField, maskFieldDimension } from "./mask-field";
import type { RangeMaskShape } from "./masks";

export async function captureMaskPixels(source: HTMLCanvasElement | string | undefined) {
  if (!source) throw new Error("照片预览还未就绪");
  let image: HTMLCanvasElement | HTMLImageElement =
    typeof source === "string" ? new Image() : source;
  if (image instanceof HTMLImageElement) {
    image.crossOrigin = "anonymous";
    image.src = source as string;
    await image.decode();
  }
  const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  if (!width || !height) throw new Error("照片预览还未就绪");
  const scale = Math.min(1, maskFieldDimension / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("无法读取照片选区");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

const linearRgb = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

function oklab(r: number, g: number, b: number): [number, number, number] {
  const lr = linearRgb[r],
    lg = linearRgb[g],
    lb = linearRgb[b];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function colorRange(pixels: ImageData, point: Point): RangeMaskShape {
  const sampled = samplePixel(pixels, point);
  if (!sampled) throw new Error("请选择照片中可见的颜色");
  const reference = oklab(...sampled);
  const { width, height, data } = pixels;
  const values = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < values.length; i++, j += 4) {
    if (!data[j + 3]) continue;
    const [l, a, b] = oklab(data[j], data[j + 1], data[j + 2]);
    const distance = Math.sqrt(
      (l - reference[0]) ** 2 * 0.55 + (a - reference[1]) ** 2 + (b - reference[2]) ** 2,
    );
    values[i] = Math.round(255 * Math.max(0, 1 - 2.4 * distance));
  }
  return {
    kind: "range",
    source: "color",
    field: encodeMaskField(width, height, values),
    min: 0.78,
    max: 1,
    feather: 0.08,
  };
}

export function luminanceRange({ width, height, data }: ImageData): RangeMaskShape {
  const values = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < values.length; i++, j += 4)
    values[i] = Math.round(0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]);
  return {
    kind: "range",
    source: "luminance",
    field: encodeMaskField(width, height, values),
    min: 0.25,
    max: 0.75,
    feather: 0.1,
  };
}

export function depthRange({ width, height, values }: DepthMap): RangeMaskShape {
  return {
    kind: "range",
    source: "depth",
    field: encodeMaskField(
      width,
      height,
      Uint8Array.from(values, (value) => Math.round(value * 255)),
    ),
    min: 0,
    max: 0.45,
    feather: 0.08,
  };
}
