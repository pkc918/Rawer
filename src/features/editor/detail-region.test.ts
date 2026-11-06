import { describe, expect, it } from "vite-plus/test";
import { decodeDetailRegion } from "./detail-region";
function regionBuffer() {
  const bytes = new ArrayBuffer(32 + 2 * 2 * 12),
    header = new DataView(bytes);
  [0x31445752, 2, 2, 3, 500, 300, 6000, 4000].forEach((v, i) => header.setUint32(i * 4, v, true));
  new Float32Array(bytes, 32).set([-0.2, 0, 4, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  return bytes;
}
describe("native detail region transport", () => {
  it("keeps original coordinates, HDR/negative values, and full dimensions without resampling", () => {
    const region = decodeDetailRegion(regionBuffer());
    expect(region.origin).toEqual([500, 300]);
    expect(region.full).toEqual([6000, 4000]);
    expect(region.width).toBe(2);
    expect(region.pixels[0]).toBeCloseTo(-0.2);
    expect(region.pixels[2]).toBe(4);
  });
  it("rejects corrupt headers, oversized crops, out-of-bounds origins and nonfinite pixels", () => {
    for (const [offset, value] of [
      [0, 0],
      [4, 2048],
      [12, 4],
      [16, 6000],
      [24, 0],
    ]) {
      const bytes = regionBuffer();
      new DataView(bytes).setUint32(offset, value, true);
      expect(() => decodeDetailRegion(bytes)).toThrow();
    }
    const bytes = regionBuffer();
    new Float32Array(bytes, 32)[0] = NaN;
    expect(() => decodeDetailRegion(bytes)).toThrow();
    expect(() => decodeDetailRegion(new ArrayBuffer(12))).toThrow();
  });
});
