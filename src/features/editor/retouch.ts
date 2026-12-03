import { maxRetouchStrokes } from "@rawer/shared";
import type { Point } from "./canvas-viewport";

export { maxRetouchStrokes };

export type RetouchMode = "remove" | "heal" | "clone";
export type RetouchStroke = {
  mode: RetouchMode;
  radius: number;
  points: Point[];
  offset?: Point;
  feather: number;
  opacity: number;
};
export type RetouchOverlayHandle = { show: (stroke?: RetouchStroke) => void };
export type RetouchSettings = { enabled: boolean; strokes: RetouchStroke[] };
export type RetouchWorkspace = {
  mode: RetouchMode;
  size: number;
  feather: number;
  opacity: number;
  showOverlay: boolean;
  visualizeSpots: boolean;
  threshold: number;
};

export const emptyRetouch: RetouchSettings = { enabled: true, strokes: [] };
export const defaultRetouchWorkspace: RetouchWorkspace = {
  mode: "remove",
  size: 25,
  feather: 65,
  opacity: 100,
  showOverlay: false,
  visualizeSpots: false,
  threshold: 50,
};
export const maxRetouchPoints = 256;
export const maxRetouchRadius = 0.065;
export const retouchRadius = (size: number) => size / 1600;
export const resolveRetouch = (settings?: RetouchSettings) => settings ?? emptyRetouch;
export const hasRetouch = (settings?: RetouchSettings) => Boolean(settings?.strokes.length);
export const activeRetouch = (settings?: RetouchSettings) =>
  settings?.enabled ? settings.strokes : [];

export function retouchStrokes(photo?: { retouch?: RetouchSettings; blemishes?: RetouchSettings }) {
  return [...activeRetouch(photo?.blemishes), ...activeRetouch(photo?.retouch)];
}

export function validateRetouch(settings: RetouchSettings) {
  const inRange = (value: number, min: number, max: number) =>
    Number.isFinite(value) && value >= min && value <= max;
  if (
    typeof settings?.enabled !== "boolean" ||
    !Array.isArray(settings.strokes) ||
    settings.strokes.length > maxRetouchStrokes ||
    settings.strokes.some(
      (stroke) =>
        !stroke ||
        !["remove", "heal", "clone"].includes(stroke.mode) ||
        !inRange(stroke.radius, 0.0005, maxRetouchRadius) ||
        !inRange(stroke.feather, 0, 1) ||
        !inRange(stroke.opacity, 0, 1) ||
        !Array.isArray(stroke.points) ||
        !stroke.points.length ||
        stroke.points.length > maxRetouchPoints ||
        stroke.points.some((p) => !p || !inRange(p.x, 0, 1) || !inRange(p.y, 0, 1)) ||
        (stroke.mode !== "remove" && !stroke.offset) ||
        (stroke.offset && (!inRange(stroke.offset.x, -1, 1) || !inRange(stroke.offset.y, -1, 1))),
    )
  )
    throw new Error("照片的移去参数无效");
}

export function brushDistance(a: Point, b: Point, aspect: number) {
  return Math.hypot((a.x - b.x) * Math.max(1, aspect), (a.y - b.y) * Math.max(1, 1 / aspect));
}

export function dustStroke(point: Point, radius: number): RetouchStroke {
  return { mode: "remove", points: [point], radius, feather: 0.45, opacity: 1 };
}
