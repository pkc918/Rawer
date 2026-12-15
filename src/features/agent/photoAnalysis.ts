import {
  AGENT_PHOTO_ANALYSIS_BINS,
  AGENT_PHOTO_ANALYSIS_GRID,
  type AgentPhotoAnalysis,
  type AgentWhiteBalanceCast,
} from "@rawer/shared";

export type PhotoPixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

type RegionAccumulator = {
  luma: number;
  saturation: number;
  shadows: number;
  highlights: number;
  weight: number;
};

type GradientBlock = {
  gradient: number;
  residualSq: number;
  count: number;
};

const DETAIL_BLOCK_SIZE = 16;
const EDGE_GRADIENT_THRESHOLD = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 100) / 100;
const percent = (value: number) => round(clamp(value, 0, 100));

function analyzeDetail(pixels: PhotoPixels, luma: Float32Array) {
  const { width, height } = pixels;
  if (width < 3 || height < 3) return { sharpness: 0, noise: 0 };
  const blockCols = Math.max(1, Math.ceil((width - 2) / DETAIL_BLOCK_SIZE));
  const blockRows = Math.max(1, Math.ceil((height - 2) / DETAIL_BLOCK_SIZE));
  const blocks: GradientBlock[] = Array.from({ length: blockCols * blockRows }, () => ({
    gradient: 0,
    residualSq: 0,
    count: 0,
  }));
  let edgeGradient = 0;
  let edgeCount = 0;

  for (let y = 1; y < height - 1; y++) {
    const blockRow = Math.min(blockRows - 1, Math.floor(((y - 1) * blockRows) / (height - 2)));
    for (let x = 1; x < width - 1; x++) {
      const index = y * width + x;
      const center = luma[index];
      const left = luma[index - 1];
      const right = luma[index + 1];
      const up = luma[index - width];
      const down = luma[index + width];
      if (center < 0 || left < 0 || right < 0 || up < 0 || down < 0) continue;
      if (center <= 2 || center >= 253) continue;
      const gx = right - left;
      const gy = down - up;
      const gradient = Math.sqrt(gx * gx + gy * gy);
      if (gradient > EDGE_GRADIENT_THRESHOLD) {
        edgeGradient += gradient;
        edgeCount += 1;
      }
      const blockCol = Math.min(blockCols - 1, Math.floor(((x - 1) * blockCols) / (width - 2)));
      const block = blocks[blockRow * blockCols + blockCol];
      block.gradient += gradient;
      const residual = center - (left + right + up + down) / 4;
      block.residualSq += residual * residual;
      block.count += 1;
    }
  }

  const sharpness = edgeCount ? percent(edgeGradient / edgeCount / 2.55) : 0;
  const sampled = blocks.filter((block) => block.count > 0);
  let noise = 0;
  if (sampled.length) {
    sampled.sort((a, b) => a.gradient / a.count - b.gradient / b.count);
    const take = Math.max(1, Math.ceil(sampled.length * 0.25));
    let residualSq = 0;
    let count = 0;
    for (let index = 0; index < take; index++) {
      residualSq += sampled[index].residualSq;
      count += sampled[index].count;
    }
    noise = percent(Math.sqrt(residualSq / Math.max(1, count)) * 4);
  }
  return { sharpness, noise };
}

export function analyzePhotoPixels(
  pixels: PhotoPixels,
  frame: { width: number; height: number } = {
    width: pixels.width,
    height: pixels.height,
  },
): AgentPhotoAnalysis {
  const { width, height, data } = pixels;
  const grid = AGENT_PHOTO_ANALYSIS_GRID;
  const luma = new Float32Array(width * height);
  const lumaHistogram = new Float64Array(256);
  const regions: RegionAccumulator[] = Array.from({ length: grid * grid }, () => ({
    luma: 0,
    saturation: 0,
    shadows: 0,
    highlights: 0,
    weight: 0,
  }));
  let totalWeight = 0;
  let lumaSum = 0;
  let shadowWeight = 0;
  let highlightWeight = 0;
  let neutralWeight = 0;
  let neutralR = 0;
  let neutralG = 0;
  let neutralB = 0;

  for (let y = 0; y < height; y++) {
    const row = Math.min(grid - 1, Math.floor((y * grid) / height));
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const offset = index * 4;
      const alpha = data[offset + 3];
      if (!alpha) {
        luma[index] = -1;
        continue;
      }
      const weight = alpha / 255;
      const red = data[offset];
      const green = data[offset + 1];
      const blue = data[offset + 2];
      const value = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      luma[index] = value;
      lumaHistogram[clamp(Math.round(value), 0, 255)] += weight;
      totalWeight += weight;
      lumaSum += value * weight;

      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      const shadow = max === 0;
      const highlight = max === 255;
      if (shadow) shadowWeight += weight;
      if (highlight) highlightWeight += weight;
      if (max > 0 && max < 255 && value >= 20 && value <= 235 && max - min <= 36) {
        neutralR += red * weight;
        neutralG += green * weight;
        neutralB += blue * weight;
        neutralWeight += weight;
      }

      const col = Math.min(grid - 1, Math.floor((x * grid) / width));
      const region = regions[row * grid + col];
      const saturation = max === 0 ? 0 : ((max - min) / max) * 100;
      region.luma += value * weight;
      region.saturation += saturation * weight;
      region.weight += weight;
      if (shadow) region.shadows += weight;
      if (highlight) region.highlights += weight;
    }
  }

  const total = totalWeight || 1;
  const histogram = Array.from({ length: AGENT_PHOTO_ANALYSIS_BINS }, (_, bin) => {
    const start = (bin * 256) / AGENT_PHOTO_ANALYSIS_BINS;
    const end = ((bin + 1) * 256) / AGENT_PHOTO_ANALYSIS_BINS;
    let weight = 0;
    for (let index = start; index < end; index++) weight += lumaHistogram[index];
    return totalWeight ? round((weight / total) * 100) : 0;
  });
  const percentile = (fraction: number) => {
    if (!totalWeight) return 0;
    const target = totalWeight * fraction;
    let cumulative = 0;
    for (let index = 0; index < lumaHistogram.length; index++) {
      cumulative += lumaHistogram[index];
      if (cumulative >= target) return round((index / 255) * 100);
    }
    return 100;
  };

  const samplePct = totalWeight ? percent((neutralWeight / totalWeight) * 100) : 0;
  let warmCool = 0;
  let greenMagenta = 0;
  if (neutralWeight > 0) {
    const red = neutralR / neutralWeight;
    const green = neutralG / neutralWeight;
    const blue = neutralB / neutralWeight;
    warmCool = round(clamp(((red - blue) / Math.max(1, red + blue)) * 100, -100, 100));
    greenMagenta = round(
      clamp(((2 * green - red - blue) / Math.max(1, red + green + blue)) * 100, -100, 100),
    );
  }
  let cast: AgentWhiteBalanceCast = "unknown";
  if (samplePct >= 2) {
    if (warmCool > 6) cast = "warm";
    else if (warmCool < -6) cast = "cool";
    else cast = "neutral";
  }

  const regionRows = [0, 1, 2] as const;
  return {
    frame: { width: frame.width, height: frame.height },
    histogram: {
      luma: histogram,
      mean: totalWeight ? percent((lumaSum / totalWeight / 255) * 100) : 0,
      p05: percentile(0.05),
      p50: percentile(0.5),
      p95: percentile(0.95),
      p99: percentile(0.99),
    },
    clipping: {
      shadowsPct: totalWeight ? percent((shadowWeight / total) * 100) : 0,
      highlightsPct: totalWeight ? percent((highlightWeight / total) * 100) : 0,
    },
    whiteBalance: {
      cast,
      warmCool,
      greenMagenta,
      samplePct,
    },
    detail: analyzeDetail(pixels, luma),
    regions: regions.map((region, index) => ({
      row: regionRows[Math.floor(index / grid)],
      col: regionRows[index % grid],
      meanLuma: region.weight ? percent((region.luma / region.weight / 255) * 100) : 0,
      meanSaturation: region.weight ? percent(region.saturation / region.weight) : 0,
      shadowsPct: region.weight ? percent((region.shadows / region.weight) * 100) : 0,
      highlightsPct: region.weight ? percent((region.highlights / region.weight) * 100) : 0,
    })),
  };
}
