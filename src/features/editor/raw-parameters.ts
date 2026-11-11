/** Values copied directly from rawler, before normalization or display conversion. */
export type RawParameters = {
  decoder: "rawler";
  rawWidth: number;
  rawHeight: number;
  bitDepth: number;
  whiteBalanceCoefficients: readonly (number | null)[];
  blackLevels: {
    width: number;
    height: number;
    cpp: number;
    levels: readonly { n: number; d: number }[];
  };
  whiteLevels: readonly number[];
  colorMatrices: readonly { illuminant: number; matrix: readonly number[] }[];
  activeArea?: unknown;
  cropArea?: unknown;
};
