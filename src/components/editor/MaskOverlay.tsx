import { useCallback, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { rasterizeMask, type MaskCoverage } from "@/features/editor/mask-coverage";
import type { MaskOverlayDraft, MaskOverlayHandle, PhotoMask } from "@/features/editor/masks";

const red = 255;
const green = 70;
const blue = 103;
const opacity = 0.48;

function createOverlayImage(context: CanvasRenderingContext2D, width: number, height: number) {
  const image = context.createImageData(width, height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = red;
    data[i + 1] = green;
    data[i + 2] = blue;
  }
  return image;
}

function clearAlpha(data: Uint8ClampedArray) {
  for (let i = 3; i < data.length; i += 4) data[i] = 0;
}

function paintCoverage(image: ImageData, width: number, coverage: MaskCoverage) {
  const { left, top, right, bottom, weights } = coverage;
  if (!weights.length) return;
  const stride = right - left;
  const data = image.data;
  for (let y = top; y < bottom; y++) {
    let source = (y - top) * stride;
    let target = (y * width + left) * 4 + 3;
    for (let x = left; x < right; x++, source++, target += 4)
      data[target] = weights[source] * opacity;
  }
}

type CachedBase = {
  width: number;
  height: number;
  components: readonly PhotoMask["components"][number][];
  inverted: boolean;
  coverage: MaskCoverage;
  image: ImageData;
};

export function MaskOverlay({
  ref,
  mask,
  aspect,
}: {
  ref?: Ref<MaskOverlayHandle>;
  mask: Pick<PhotoMask, "components" | "inverted">;
  aspect: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ mask, aspect });
  latest.current = { mask, aspect };
  const draft = useRef<MaskOverlayDraft>(undefined);
  const base = useRef<CachedBase>(undefined);
  const output = useRef<{ width: number; height: number; image: ImageData }>(undefined);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const { aspect, mask } = latest.current;
    if (!canvas || !Number.isFinite(aspect) || aspect <= 0) return;
    const width = Math.max(1, Math.round(560 * Math.min(1, aspect)));
    const height = Math.max(1, Math.round(560 * Math.min(1, 1 / aspect)));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    const image =
      output.current?.width === width && output.current.height === height
        ? output.current.image
        : createOverlayImage(context, width, height);
    if (output.current?.image !== image) output.current = { width, height, image };

    let cached = base.current;
    if (
      !cached ||
      cached.width !== width ||
      cached.height !== height ||
      cached.components !== mask.components ||
      cached.inverted !== mask.inverted
    ) {
      const coverage = rasterizeMask(mask, { width, height });
      const baseImage =
        cached?.width === width && cached.height === height
          ? cached.image
          : createOverlayImage(context, width, height);
      clearAlpha(baseImage.data);
      paintCoverage(baseImage, width, coverage);
      cached = {
        width,
        height,
        components: mask.components,
        inverted: mask.inverted,
        coverage,
        image: baseImage,
      };
      base.current = cached;
    }

    const current = draft.current;
    if (!current) {
      image.data.set(cached.image.data);
    } else if (current.action === "new") {
      clearAlpha(image.data);
      const coverage = rasterizeMask(
        { components: [current.component], inverted: false },
        { width, height },
      );
      paintCoverage(image, width, coverage);
    } else if (
      current.action === "replace" ||
      current.component.operation === "intersect" ||
      mask.inverted
    ) {
      const components = [...mask.components];
      if (current.action === "replace") components[current.index!] = current.component;
      else components.push(current.component);
      clearAlpha(image.data);
      const coverage = rasterizeMask({ components, inverted: mask.inverted }, { width, height });
      paintCoverage(image, width, coverage);
    } else {
      image.data.set(cached.image.data);
      const draftCoverage = rasterizeMask(
        { components: [current.component], inverted: false },
        { width, height },
      );
      if (draftCoverage.weights.length) {
        const baseCoverage = cached.coverage;
        const baseStride = baseCoverage.right - baseCoverage.left;
        const draftStride = draftCoverage.right - draftCoverage.left;
        const subtract = current.component.operation === "subtract";
        const x0 = Math.max(0, draftCoverage.left);
        const x1 = Math.min(width, draftCoverage.right);
        const y0 = Math.max(0, draftCoverage.top);
        const y1 = Math.min(height, draftCoverage.bottom);
        for (let y = y0; y < y1; y++) {
          let draftIndex = (y - draftCoverage.top) * draftStride + x0 - draftCoverage.left;
          for (let x = x0; x < x1; x++, draftIndex++) {
            const draftWeight = draftCoverage.weights[draftIndex];
            if (!draftWeight) continue;
            const insideBase =
              x >= baseCoverage.left &&
              x < baseCoverage.right &&
              y >= baseCoverage.top &&
              y < baseCoverage.bottom;
            const baseWeight = insideBase
              ? baseCoverage.weights[(y - baseCoverage.top) * baseStride + x - baseCoverage.left]
              : 0;
            const combined = subtract
              ? Math.round(baseWeight * (1 - draftWeight / 255))
              : Math.max(baseWeight, draftWeight);
            image.data[(y * width + x) * 4 + 3] = combined * opacity;
          }
        }
      }
    }
    context.putImageData(image, 0, 0);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      preview(next) {
        draft.current = next;
        draw();
      },
    }),
    [draw],
  );

  useLayoutEffect(() => {
    draw();
  }, [aspect, mask.components, mask.inverted, draw]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}
