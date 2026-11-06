import type { Point, Size } from "./canvas-viewport";
export type DetailView = "sharpen" | "noise";
export type DetailViewport = Size & { fullWidth: number; fullHeight: number };
export type InspectorLayout = Size & { x?: number; y: number };
export const defaultInspectorLayout: InspectorLayout = { width: 320, height: 280, y: 0 };
export const defaultDetailViewport: DetailViewport = {
  width: 0.06,
  height: 0.06,
  fullWidth: 6000,
  fullHeight: 4000,
};
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export function clampDetailPoint(point: Point, viewport: Size): Point {
  const w = clamp(viewport.width, 0, 1),
    h = clamp(viewport.height, 0, 1);
  return { x: clamp(point.x, w / 2, 1 - w / 2), y: clamp(point.y, h / 2, 1 - h / 2) };
}
export function detailSelectionRect(point: Point, viewport: Size) {
  const center = clampDetailPoint(point, viewport),
    width = clamp(viewport.width, 0, 1),
    height = clamp(viewport.height, 0, 1);
  return { x: center.x - width / 2, y: center.y - height / 2, width, height };
}
/** Keep all controls reachable when the sidebar, filmstrip or app size changes. */
export function fitInspector(layout: InspectorLayout, bounds: Size) {
  const maxWidth = Math.min(
    bounds.width,
    bounds.width < 1000 ? Math.max(240, Math.min(360, bounds.width * 0.48)) : 640,
  );
  const maxHeight = Math.min(
    bounds.height,
    bounds.height < 600 ? Math.max(200, Math.min(320, bounds.height * 0.68)) : 560,
  );
  const width = Math.floor(clamp(layout.width, Math.min(240, maxWidth), maxWidth));
  const height = Math.floor(clamp(layout.height, Math.min(200, maxHeight), maxHeight));
  return {
    width,
    height,
    x: clamp(layout.x ?? bounds.width - width, 0, bounds.width - width),
    y: clamp(layout.y, 0, bounds.height - height),
  };
}
const storageKey = "rawer.detail-inspector.layout.v1";
export function readInspectorLayout(): InspectorLayout {
  try {
    const p = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (
      p &&
      [p.width, p.height, p.y].every((v) => typeof v === "number" && Number.isFinite(v)) &&
      (p.x === undefined || (typeof p.x === "number" && Number.isFinite(p.x)))
    )
      return {
        width: clamp(p.width, 240, 640),
        height: clamp(p.height, 200, 560),
        y: Math.max(0, p.y),
        x: p.x === undefined ? undefined : Math.max(0, p.x),
      };
  } catch {
    /* Storage is optional; editor preferences never affect photo settings. */
  }
  return { ...defaultInspectorLayout };
}
export function saveInspectorLayout(layout: InspectorLayout) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(layout));
  } catch {
    /* Private browsing may deny preference storage. */
  }
}
