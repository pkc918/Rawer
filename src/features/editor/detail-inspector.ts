import type { Point, Size } from "./canvas-viewport";
export type DetailView = "sharpen" | "noise";
export type DetailViewport = Size & { fullWidth: number; fullHeight: number };
export type InspectorLayout = Size & { x?: number; y: number; manualSize?: boolean };
export const inspectorToolbarHeight = 32;
export const defaultInspectorLayout: InspectorLayout = { width: 240, height: 272, y: 0 };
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
  const maxWidth = Math.min(640, bounds.width),
    maxHeight = Math.min(560, bounds.height);
  const minWidth = Math.min(168, maxWidth),
    minHeight = Math.min(136, maxHeight);
  const area = bounds.width * bounds.height * (layout.manualSize ? 0.25 : 0.12);
  if (!layout.manualSize) {
    // Width includes both borders. A 32px toolbar leaves an exactly square image.
    const areaWidth =
      (Math.sqrt(inspectorToolbarHeight ** 2 + 4 * area) - inspectorToolbarHeight) / 2;
    const width = Math.floor(
      Math.min(
        maxWidth,
        Math.max(minWidth, Math.min(defaultInspectorLayout.width, areaWidth)),
        Math.max(0, maxHeight - inspectorToolbarHeight),
      ),
    );
    const height = Math.min(maxHeight, width + inspectorToolbarHeight);
    return {
      width,
      height,
      x: clamp(layout.x ?? bounds.width - width, 0, bounds.width - width),
      y: clamp(layout.y, 0, bounds.height - height),
      manualSize: layout.manualSize,
    };
  }
  const requestedWidth = clamp(layout.width, minWidth, maxWidth);
  const requestedHeight = clamp(layout.height, minHeight, maxHeight);
  // Default loupe aims for 12% of the usable canvas; explicit enlargement may use 25%.
  // Keep the toolbar usable on unusually narrow canvases rather than hiding controls.
  const scale = Math.min(1, Math.sqrt(area / Math.max(1, requestedWidth * requestedHeight)));
  const width = Math.floor(clamp(requestedWidth * scale, minWidth, maxWidth));
  const height = Math.floor(
    clamp(Math.min(requestedHeight * scale, area / Math.max(1, width)), minHeight, maxHeight),
  );
  return {
    width,
    height,
    x: clamp(layout.x ?? bounds.width - width, 0, bounds.width - width),
    y: clamp(layout.y, 0, bounds.height - height),
    manualSize: layout.manualSize,
  };
}
const storageKey = "rawer.detail-inspector.layout.v2";
export function readInspectorLayout(): InspectorLayout {
  try {
    const current = localStorage.getItem(storageKey);
    const p = JSON.parse(
      current ?? localStorage.getItem("rawer.detail-inspector.layout.v1") ?? "null",
    );
    if (
      p &&
      [p.width, p.height, p.y].every((v) => typeof v === "number" && Number.isFinite(v)) &&
      (p.x === undefined || (typeof p.x === "number" && Number.isFinite(p.x)))
    )
      return {
        width: current ? clamp(p.width, 168, 640) : defaultInspectorLayout.width,
        height: current ? clamp(p.height, 136, 560) : defaultInspectorLayout.height,
        y: Math.max(0, p.y),
        x: p.x === undefined ? undefined : Math.max(0, p.x),
        manualSize: current && p.manualSize === true ? true : undefined,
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
