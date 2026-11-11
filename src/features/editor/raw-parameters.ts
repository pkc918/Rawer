/** Values copied from the source decoder before PhotoCraft base development. */
export type RawParameters = {
  /** The PhotoCraft identifier is accepted for older saved source records. */
  decoder: "rawer-raw" | "rawer-cr3" | "photocraft-raw";
  rawWidth: number;
  rawHeight: number;
  bitDepth: number | null;
  whiteBalanceCoefficients: readonly (number | null)[] | null;
  blackLevels: readonly number[];
  whiteLevels: readonly number[];
  activeArea: readonly number[];
  cropArea: readonly number[];
  baselineExposure: number;
  cameraCalibrations: readonly (readonly (readonly number[])[])[];
};
