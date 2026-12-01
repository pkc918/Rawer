import type { Matrix } from "@rawer/shared";
export {
  type Matrix,
  type PhotoOrientation,
  type OrientationAction,
  changeOrientation,
  transposePhoto,
  orientedAspect,
  centeredOrientation,
  type GeometryGuide,
  uprightModes,
  type UprightMode,
  geometryControls,
  manualGeometryKeys,
  type GeometrySettings,
  defaultGeometry,
  identityGeometry,
  multiplyGeometry,
  invertGeometry,
  projectGeometry,
  validateGeometry,
  hasGeometry,
  sameGeometry,
  geometryMatrix,
} from "@rawer/shared";

export function geometryCss(
  matrix: Matrix | undefined,
  width: number,
  height: number,
  outputWidth = width,
  outputHeight = height,
) {
  if (!matrix || !width || !height) return;
  const [a, b, c, d, e, f, g, h, i] = matrix;
  return `matrix3d(${[
    (a * outputWidth) / width,
    (d * outputHeight) / width,
    0,
    g / width,
    (b * outputWidth) / height,
    (e * outputHeight) / height,
    0,
    h / height,
    0,
    0,
    1,
    0,
    c * outputWidth,
    f * outputHeight,
    0,
    i,
  ].join(",")})`;
}
