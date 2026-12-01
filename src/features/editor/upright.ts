import {
  centeredOrientation,
  identityGeometry,
  invertGeometry,
  multiplyGeometry,
  orientedAspect,
  projectGeometry,
  transposePhoto,
  type GeometryGuide,
  type GeometrySettings,
  type Matrix,
  type UprightMode,
} from "./geometry";

type Axis = "horizontal" | "vertical";
type Line = { axis: Axis; x: number; y: number; c: number; weight: number };

function guideLine({ start, end }: GeometryGuide, aspect: number): Line | undefined {
  const dx = end.x - start.x,
    dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.015) return;
  const x = -dy / length,
    y = dx / length;
  return {
    axis: Math.abs(dx * aspect) >= Math.abs(dy) ? "horizontal" : "vertical",
    x,
    y,
    c: -x * ((start.x + end.x) / 2 - 0.5) - y * ((start.y + end.y) / 2 - 0.5),
    weight: Math.hypot(dx * aspect, dy),
  };
}

/** Vote for strong, nearly axial lines in the editor's downsampled analysis image. */
function detectLines({ data, width, height }: ImageData): Line[] {
  if (width < 8 || height < 8) return [];
  const luma = new Float32Array(width * height);
  for (let i = 0; i < luma.length; i++)
    luma[i] = data[4 * i] * 0.2126 + data[4 * i + 1] * 0.7152 + data[4 * i + 2] * 0.0722;

  const edges: { x: number; y: number; nx: number; ny: number; weight: number }[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (data[i * 4 + 3] < 240) continue;
      const gx = luma[i + 1] - luma[i - 1],
        gy = luma[i + width] - luma[i - width];
      const weight = Math.hypot(gx, gy);
      if (weight >= 24)
        edges.push({
          x: x - width / 2,
          y: y - height / 2,
          nx: gx / weight,
          ny: gy / weight,
          weight: Math.min(weight, 90),
        });
    }
  }

  const radius = Math.ceil(Math.hypot(width, height) / 4);
  const lines: Line[] = [];
  for (const axis of ["horizontal", "vertical"] as const) {
    const candidates: (Line & { angle: number; offset: number })[] = [];
    for (let angle = -32; angle <= 32; angle += 2) {
      const radians = (angle * Math.PI) / 180;
      const x = axis === "vertical" ? Math.cos(radians) : Math.sin(radians);
      const y = axis === "vertical" ? Math.sin(radians) : Math.cos(radians);
      const bins = new Float32Array(2 * radius + 1);
      for (const edge of edges) {
        if (Math.abs(edge.nx * x + edge.ny * y) < 0.94) continue;
        bins[Math.round((edge.x * x + edge.y * y) / 2) + radius] += edge.weight;
      }
      const length = axis === "vertical" ? height : width;
      for (let i = 1; i < bins.length - 1; i++) {
        if (bins[i] < length * 9 || bins[i] < bins[i - 1] || bins[i] <= bins[i + 1]) continue;
        const offset = (i - radius) * 2;
        candidates.push({
          axis,
          x: x * width,
          y: y * height,
          c: -offset,
          weight: bins[i],
          angle,
          offset,
        });
      }
    }
    candidates.sort((a, b) => b.weight - a.weight);
    const selected: typeof candidates = [];
    for (const line of candidates) {
      if (
        selected.some(
          (other) =>
            Math.abs(line.offset - other.offset) < radius * 0.17 &&
            Math.abs(line.angle - other.angle) < 10,
        )
      )
        continue;
      selected.push(line);
      if (selected.length === 6) break;
    }
    lines.push(...selected);
  }
  return lines;
}

function vanishingPoint(lines: Line[]) {
  // Use the strongest separated pair so duplicate edges do not dominate the fit.
  const first = lines[0];
  if (!first) return;
  const axisOffset = ({ x, y, c }: Line) => -c / (first.axis === "horizontal" ? y : x);
  const second = lines
    .slice(1)
    .find((line) => Math.abs(axisOffset(first) - axisOffset(line)) > 0.09);
  if (!second) return;
  return {
    x: first.y * second.c - first.c * second.y,
    y: first.c * second.x - first.x * second.c,
    w: first.x * second.y - first.y * second.x,
  };
}

export function uprightCorrection(
  mode: UprightMode,
  aspect: number,
  pixels?: ImageData,
  guides: GeometryGuide[] = [],
): Matrix | undefined {
  if (mode === "off" || !(aspect > 0)) return;
  if (mode === "guided" && guides.length < 2) return;
  const lines =
    mode === "guided"
      ? guides.map((guide) => guideLine(guide, aspect)).filter((line) => line !== undefined)
      : pixels
        ? detectLines(pixels)
        : [];
  const horizontal = lines.filter((line) => line.axis === "horizontal");
  const vertical = lines.filter((line) => line.axis === "vertical");
  if (mode === "guided" && lines.length < 2) return;
  if (!lines.length || (mode === "level" && !horizontal.length)) return;

  const h = ["auto", "full", "guided"].includes(mode) ? vanishingPoint(horizontal) : undefined;
  const v = mode === "level" ? undefined : vanishingPoint(vertical);
  const det = h && v ? h.x * v.y - h.y * v.x : 0;
  let p = h && h.x ? -h.w / h.x : 0;
  let q = v && v.y ? -v.w / v.y : 0;
  if (h && v && det) {
    p = (h.y * v.w - h.w * v.y) / det;
    q = (h.w * v.x - h.x * v.w) / det;
  }
  // Keep the projective horizon safely outside the finite photo.
  const limit = Math.max(1, (Math.abs(p) + Math.abs(q)) / 1.45);
  p /= limit;
  q /= limit;
  const slope = (axisLines: Line[]) => {
    const total = axisLines.reduce((sum, { weight }) => sum + weight, 0);
    return total
      ? axisLines.reduce((sum, { axis, x, y, c, weight }) => {
          const dx = x - c * p,
            dy = y - c * q;
          return sum + weight * (axis === "horizontal" ? -dx / dy : -dy / dx);
        }, 0) / total
      : 0;
  };
  const hs = slope(horizontal);
  const vs = slope(vertical);
  const rotate = Math.atan(hs / aspect);
  const c = Math.cos(rotate),
    s = Math.sin(rotate);
  const alignVertical = mode !== "level" && vertical.length;
  const alignHorizontal = mode !== "level" && horizontal.length;
  const fit = mode === "auto" ? 0.85 : 1;
  const result: Matrix = [
    1 + (c - 1) * fit,
    (alignVertical ? -vs * c : s / aspect) * fit,
    0,
    (alignHorizontal ? -hs * c : -s * aspect) * fit,
    1 + (c - 1) * fit,
    0,
    p * fit,
    q * fit,
    1,
  ];
  if (result.some((n) => !Number.isFinite(n) || Math.abs(n) > 4)) return;
  if (Math.abs(result[0] * result[4] - result[1] * result[3]) < 0.1) return;
  if (result.every((n, index) => Math.abs(n - identityGeometry[index]) < 1e-5))
    return identityGeometry;
  return result;
}

/** Compute Upright from the current viewing orientation; store it in the source orientation. */
export function orientedUpright(
  mode: UprightMode,
  value: GeometrySettings,
  sourceAspect: number,
  pixels?: ImageData,
  guides = value.guides,
) {
  const orientation = value.orientation;
  if (!orientation || !(orientation.turns || orientation.flipX || orientation.flipY))
    return uprightCorrection(mode, sourceAspect, pixels, guides);

  const matrix = centeredOrientation(orientation);
  const orient = (x: number, y: number) => {
    const point = projectGeometry(matrix, { x: x - 0.5, y: y - 0.5 });
    return { x: point.x + 0.5, y: point.y + 0.5 };
  };
  const orientedGuides = guides?.map(({ start, end }) => ({
    start: orient(start.x, start.y),
    end: orient(end.x, end.y),
  }));
  let image = pixels;
  if (pixels && mode !== "guided" && mode !== "off") {
    const swapped = transposePhoto(value);
    const width = swapped ? pixels.height : pixels.width;
    const height = swapped ? pixels.width : pixels.height;
    const data = new Uint8ClampedArray(pixels.data.length);
    for (let y = 0; y < pixels.height; y++) {
      for (let x = 0; x < pixels.width; x++) {
        const next = orient((x + 0.5) / pixels.width, (y + 0.5) / pixels.height);
        const from = (y * pixels.width + x) * 4;
        const to = (Math.floor(next.y * height) * width + Math.floor(next.x * width)) * 4;
        for (let channel = 0; channel < 4; channel++)
          data[to + channel] = pixels.data[from + channel];
      }
    }
    image = { ...pixels, width, height, data };
  }
  const correction = uprightCorrection(
    mode,
    orientedAspect(value, sourceAspect),
    image,
    orientedGuides,
  );
  return (
    correction && multiplyGeometry(invertGeometry(matrix)!, multiplyGeometry(correction, matrix))
  );
}
