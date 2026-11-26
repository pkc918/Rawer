import {
  resolveCurves,
  resolveMixer,
  resolveGrading,
  resolveDetails,
  resolveOptics,
  resolveLensBlur,
  resolveCalibration,
  defaultCrop,
  type AgentPhotoSnapshot,
} from "@rawer/shared";

/** Small synthetic JPEG transport payload; model and renderer responses are mocked in tests. */
export function agentPhoto(): AgentPhotoSnapshot {
  return {
    isRaw: false,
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
