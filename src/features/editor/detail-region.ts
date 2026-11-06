import type { RawPreviewPixels } from "./raw-preview-renderer";
export type DetailRegionPixels = RawPreviewPixels & {
  origin: [number, number];
  full: [number, number];
};
/** RWD1 transports an unscaled, oriented, bounded original-pixel crop. */
export function decodeDetailRegion(bytes: ArrayBuffer): DetailRegionPixels {
  if (bytes.byteLength < 32) throw new Error("原尺寸预览数据不完整");
  const header = new DataView(bytes);
  const width = header.getUint32(4, true),
    height = header.getUint32(8, true);
  const origin: [number, number] = [header.getUint32(16, true), header.getUint32(20, true)];
  const full: [number, number] = [header.getUint32(24, true), header.getUint32(28, true)];
  if (
    header.getUint32(0, true) !== 0x31445752 ||
    header.getUint32(12, true) !== 3 ||
    !width ||
    !height ||
    width > 1024 ||
    height > 1024 ||
    !full[0] ||
    !full[1] ||
    full[0] * full[1] > 80000000 ||
    origin[0] + width > full[0] ||
    origin[1] + height > full[1] ||
    bytes.byteLength !== 32 + width * height * 12
  )
    throw new Error("原尺寸预览数据无效");
  const pixels = new Float32Array(bytes, 32);
  if (pixels.some((v) => !Number.isFinite(v))) throw new Error("原尺寸预览像素无效");
  return { width, height, origin, full, pixels };
}
