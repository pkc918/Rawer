import {
  resolveCurves,
  resolveMixer,
  resolveGrading,
  resolveDetails,
  resolveOptics,
  resolveLensBlur,
  resolveCalibration,
  defaultCrop,
  type AgentPhotoAnalysis,
  type AgentPhotoSnapshot,
} from "@rawer/shared";

export function agentPhotoAnalysis(): AgentPhotoAnalysis {
  return {
    frame: { width: 8, height: 8 },
    histogram: {
      luma: Array.from({ length: 32 }, (_, index) => (index === 8 || index === 24 ? 50 : 0)),
      mean: 50,
      p05: 25,
      p50: 25,
      p95: 75,
      p99: 75,
    },
    clipping: { shadowsPct: 2, highlightsPct: 3 },
    whiteBalance: {
      cast: "neutral",
      warmCool: 0,
      greenMagenta: 0,
      samplePct: 40,
    },
    detail: { sharpness: 35, noise: 12 },
    regions: Array.from({ length: 9 }, (_, index) => ({
      row: Math.floor(index / 3) as 0 | 1 | 2,
      col: (index % 3) as 0 | 1 | 2,
      meanLuma: 50,
      meanSaturation: 10,
      shadowsPct: 2,
      highlightsPct: 3,
    })),
  };
}

/** Small synthetic JPEG transport payload; model and renderer responses are mocked in tests. */
export function agentPhoto(): AgentPhotoSnapshot {
  return {
    isRaw: false,
    analysis: agentPhotoAnalysis(),
    image: { mimeType: "image/jpeg", width: 8, height: 8, dataBase64: "/9j/2Q==" },
    parameters: {
      light: { exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0 },
      color: {
        whiteBalance: "as-shot",
        temperatureScale: "relative",
        temperature: 0,
        tint: 0,
        saturation: 0,
        vibrance: 0,
      },
      effects: {
        texture: 0,
        clarity: 0,
        dehaze: 0,
        vignette: 0,
        grain: 0,
        grainSize: 25,
        grainRoughness: 50,
      },
      curves: resolveCurves(),
      mixer: resolveMixer(),
      grading: resolveGrading(),
      details: resolveDetails(),
      optics: resolveOptics(),
      lensBlur: resolveLensBlur(),
      calibration: resolveCalibration(),
      crop: { ...defaultCrop },
    },
  };
}
