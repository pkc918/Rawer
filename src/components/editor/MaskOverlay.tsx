import { useLayoutEffect, useRef } from "react";
import { rasterizeMask } from "@/features/editor/mask-coverage";
import type { PhotoMask } from "@/features/editor/masks";

export function MaskOverlay({
  mask,
  aspect,
}: {
  mask: Pick<PhotoMask, "components" | "inverted">;
  aspect: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { components, inverted } = mask;
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || !Number.isFinite(aspect) || aspect <= 0) return;
    const width = Math.max(1, Math.round(560 * Math.min(1, aspect)));
    const height = Math.max(1, Math.round(560 * Math.min(1, 1 / aspect)));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { left, top, right, bottom, weights } = rasterizeMask(
      { components, inverted },
      { width, height },
    );
    ctx.clearRect(0, 0, width, height);
    if (!weights.length) return;
    const pixels = ctx.createImageData(right - left, bottom - top);
    for (let i = 0; i < weights.length; i++) {
      pixels.data[i * 4] = 255;
      pixels.data[i * 4 + 1] = 70;
      pixels.data[i * 4 + 2] = 103;
      pixels.data[i * 4 + 3] = weights[i] * 0.48;
    }
    ctx.putImageData(pixels, left, top);
  }, [aspect, components, inverted]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}
