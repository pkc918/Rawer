export const AGENT_PHOTO_ANALYSIS_BINS = 32;
export const AGENT_PHOTO_ANALYSIS_GRID = 3;
export const AGENT_PHOTO_ANALYSIS_MAX_DIMENSION = 1600;

export type AgentWhiteBalanceCast = "warm" | "cool" | "neutral" | "unknown";

export type AgentPhotoRegionAnalysis = {
  row: 0 | 1 | 2;
  col: 0 | 1 | 2;
  meanLuma: number;
  meanSaturation: number;
  shadowsPct: number;
  highlightsPct: number;
};

export type AgentPhotoAnalysis = {
  frame: { width: number; height: number };
  histogram: {
    luma: number[];
    mean: number;
    p05: number;
    p50: number;
    p95: number;
    p99: number;
  };
  clipping: { shadowsPct: number; highlightsPct: number };
  whiteBalance: {
    cast: AgentWhiteBalanceCast;
    warmCool: number;
    greenMagenta: number;
    samplePct: number;
  };
  detail: { sharpness: number; noise: number };
  regions: AgentPhotoRegionAnalysis[];
};

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));
const finite = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const percentage = (value: unknown): value is number => finite(value, 0, 100);
const bias = (value: unknown): value is number => finite(value, -100, 100);
const keys = (value: Record<string, unknown>, allowed: readonly string[]) =>
  Object.keys(value).length === allowed.length &&
  allowed.every((key) => Object.prototype.hasOwnProperty.call(value, key));

export function isAgentPhotoAnalysis(value: unknown): value is AgentPhotoAnalysis {
  if (
    !record(value) ||
    !keys(value, ["frame", "histogram", "clipping", "whiteBalance", "detail", "regions"])
  )
    return false;
  const frame = value.frame;
  const histogram = value.histogram;
  const clipping = value.clipping;
  const whiteBalance = value.whiteBalance;
  const detail = value.detail;
  if (!record(frame) || !keys(frame, ["width", "height"])) return false;
  const width = frame.width;
  const height = frame.height;
  if (typeof width !== "number" || typeof height !== "number") return false;
  if (!Number.isInteger(width) || width < 1 || width > AGENT_PHOTO_ANALYSIS_MAX_DIMENSION)
    return false;
  if (!Number.isInteger(height) || height < 1 || height > AGENT_PHOTO_ANALYSIS_MAX_DIMENSION)
    return false;
  if (
    !record(histogram) ||
    !keys(histogram, ["luma", "mean", "p05", "p50", "p95", "p99"]) ||
    !Array.isArray(histogram.luma) ||
    histogram.luma.length !== AGENT_PHOTO_ANALYSIS_BINS ||
    !histogram.luma.every(percentage)
  )
    return false;
  const { mean, p05, p50, p95, p99 } = histogram;
  if (
    !percentage(mean) ||
    !percentage(p05) ||
    !percentage(p50) ||
    !percentage(p95) ||
    !percentage(p99)
  )
    return false;
  if (!(p05 <= p50 && p50 <= p95 && p95 <= p99)) return false;
  if (
    !record(clipping) ||
    !keys(clipping, ["shadowsPct", "highlightsPct"]) ||
    !percentage(clipping.shadowsPct) ||
    !percentage(clipping.highlightsPct) ||
    !record(whiteBalance) ||
    !keys(whiteBalance, ["cast", "warmCool", "greenMagenta", "samplePct"]) ||
    !["warm", "cool", "neutral", "unknown"].includes(String(whiteBalance.cast)) ||
    !bias(whiteBalance.warmCool) ||
    !bias(whiteBalance.greenMagenta) ||
    !percentage(whiteBalance.samplePct) ||
    !record(detail) ||
    !keys(detail, ["sharpness", "noise"]) ||
    !percentage(detail.sharpness) ||
    !percentage(detail.noise) ||
    !Array.isArray(value.regions) ||
    value.regions.length !== AGENT_PHOTO_ANALYSIS_GRID ** 2
  )
    return false;
  const histogramTotal = histogram.luma.reduce((sum, bin) => sum + bin, 0);
  if (histogramTotal !== 0 && (histogramTotal < 98 || histogramTotal > 102)) return false;
  return value.regions.every((region, index) => {
    if (
      !record(region) ||
      !keys(region, ["row", "col", "meanLuma", "meanSaturation", "shadowsPct", "highlightsPct"]) ||
      region.row !== Math.floor(index / AGENT_PHOTO_ANALYSIS_GRID) ||
      region.col !== index % AGENT_PHOTO_ANALYSIS_GRID
    )
      return false;
    return (
      percentage(region.meanLuma) &&
      percentage(region.meanSaturation) &&
      percentage(region.shadowsPct) &&
      percentage(region.highlightsPct)
    );
  });
}
