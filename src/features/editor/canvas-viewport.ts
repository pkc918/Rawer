export type CanvasView = { x: number; y: number; scale: number };
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export function fitCanvas(image: Size, viewport: Size): CanvasView {
  const scale =
    image.width > 0 && image.height > 0
      ? Math.max(
          0.001,
          Math.min(
            1,
            Math.max(1, viewport.width - 64) / image.width,
            Math.max(1, viewport.height - 64) / image.height,
          ),
        )
      : 1;
  return { x: 0, y: 0, scale };
}

// Keep the image point under the cursor stationary while changing scale.
export function zoomCanvas(view: CanvasView, scale: number, anchor: Point): CanvasView {
  const nextScale = Math.max(0.001, Math.min(32, scale));
  const ratio = nextScale / view.scale;
  return {
    x: anchor.x - (anchor.x - view.x) * ratio,
    y: anchor.y - (anchor.y - view.y) * ratio,
    scale: nextScale,
  };
}
