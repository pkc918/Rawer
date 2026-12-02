import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import type { RetouchOverlayHandle, RetouchStroke } from "@/features/editor/retouch";

export function RetouchOverlay({
  ref,
  width,
  height,
}: {
  ref: Ref<RetouchOverlayHandle>;
  width: number;
  height: number;
}) {
  const [stroke, show] = useState<RetouchStroke>();
  useImperativeHandle(ref, () => ({ show }), []);
  if (!stroke || !width || !height) return null;
  const first = stroke.points[0];
  const radius = Math.min(width, height) * stroke.radius;
  return (
    <svg
      className="pointer-events-none absolute inset-0 size-full"
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {stroke.points.length === 1 ? (
        <circle cx={first.x * width} cy={first.y * height} r={radius} className="fill-primary/45" />
      ) : (
        <polyline
          points={stroke.points.map(({ x, y }) => `${x * width},${y * height}`).join(" ")}
          strokeWidth={radius * 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="fill-none stroke-primary/45"
        />
      )}
      {stroke.offset && (
        <circle
          cx={(first.x + stroke.offset.x) * width}
          cy={(first.y + stroke.offset.y) * height}
          r={radius}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
          className="fill-none stroke-white"
        />
      )}
    </svg>
  );
}

export function SpotVisualization({ pixels, threshold }: { pixels: ImageData; threshold: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { width, height, data } = pixels;
    const result = context.createImageData(width, height);
    const light = (index: number) =>
      data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722;
    for (let y = 0; y < height; y++) {
      const top = Math.max(0, y - 1) * width;
      const bottom = Math.min(height - 1, y + 1) * width;
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        const left = (y * width + Math.max(0, x - 1)) * 4;
        const right = (y * width + Math.min(width - 1, x + 1)) * 4;
        const edge = Math.hypot(
          light(left) - light(right),
          light((top + x) * 4) - light((bottom + x) * 4),
        );
        const value = (edge - threshold * 0.35) * 12;
        result.data[index] = result.data[index + 1] = result.data[index + 2] = value;
        result.data[index + 3] = data[index + 3];
      }
    }
    context.putImageData(result, 0, 0);
  }, [pixels, threshold]);
  return (
    <canvas
      ref={canvas}
      width={pixels.width}
      height={pixels.height}
      aria-label="污点可视化预览"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}
