import {
  brushDistance,
  dustStroke,
  maxRetouchRadius,
  maxRetouchStrokes,
  type RetouchSettings,
} from "./retouch";

export function newDustStrokes(pixels: ImageData, settings: RetouchSettings) {
  const aspect = pixels.width / pixels.height;
  return detectDust(pixels)
    .filter((candidate) =>
      settings.strokes.every(
        (stroke) =>
          brushDistance(candidate.points[0], stroke.points[0], aspect) > stroke.radius * 2,
      ),
    )
    .slice(0, maxRetouchStrokes - settings.strokes.length);
}

/** Finds compact dark spots with a bright, even ring around them. */
export function detectDust({ data, width, height }: ImageData) {
  const shortSide = Math.min(width, height);
  const radius = Math.max(2, Math.round(shortSide * 0.008));
  const ring = radius * 2;
  const luminance = new Float32Array(width * height);
  for (let i = 0; i < luminance.length; i++) {
    const p = i * 4;
    luminance[i] = data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722;
  }
  const candidates: { x: number; y: number; score: number }[] = [];
  const offsets = [
    -ring,
    ring,
    -ring * width,
    ring * width,
    -radius * (width + 1),
    -radius * (width - 1),
    radius * (width - 1),
    radius * (width + 1),
  ];
  for (let y = ring; y < height - ring; y++) {
    for (let x = ring; x < width - ring; x++) {
      const index = y * width + x;
      const center = luminance[index];
      if (center > 220 || data[index * 4 + 3] < 255) continue;
      let minimum = 255;
      let maximum = 0;
      for (const offset of offsets) {
        minimum = Math.min(minimum, luminance[index + offset]);
        maximum = Math.max(maximum, luminance[index + offset]);
      }
      const score = minimum - center;
      if (minimum >= 95 && maximum - minimum < 15 && score >= 12 && score <= 90)
        candidates.push({ x, y, score });
    }
  }
  const centers: typeof candidates = [];
  for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
    if (centers.some(({ x, y }) => Math.hypot(x - candidate.x, y - candidate.y) < ring * 2))
      continue;
    centers.push(candidate);
    if (centers.length >= maxRetouchStrokes) break;
  }
  return centers.map(({ x, y }) =>
    dustStroke(
      { x: (x + 0.5) / width, y: (y + 0.5) / height },
      Math.min(ring / shortSide, maxRetouchRadius),
    ),
  );
}
