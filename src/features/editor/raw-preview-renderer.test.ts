import { describe, expect, it } from "vite-plus/test";
import { decodePreviewPixels } from "./raw-preview-renderer";

function packet(width = 2, height = 1) {
  const bytes = new ArrayBuffer(16 + width * height * 12);
  const header = new DataView(bytes);
  [0x31525752, width, height, 3].forEach((value, i) => header.setUint32(i * 4, value, true));
  return bytes;
}

describe("scene-linear RAW preview transport", () => {
  it("retains HDR highlights and negative values without clipping or gamma encoding", () => {
    const bytes = packet();
    new Float32Array(bytes, 16).set([-0.25, 0, 0.5, 1, 4, 16]);
    const decoded = decodePreviewPixels(bytes);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(1);
    expect(Array.from(decoded.pixels)).toEqual([-0.25, 0, 0.5, 1, 4, 16]);
    expect(decoded.pixels.buffer).toBe(bytes);
  });

  it("rejects invalid headers, versions, channel counts, dimensions and truncated packets", () => {
    const invalid = [new ArrayBuffer(0), packet().slice(0, 20), packet(0), packet(1601)];
    for (const [offset, value] of [
      [0, 0],
      [12, 4],
    ]) {
      const bytes = packet();
      new DataView(bytes).setUint32(offset, value, true);
      invalid.push(bytes);
    }
    for (const bytes of invalid) expect(() => decodePreviewPixels(bytes)).toThrow();
  });
});
