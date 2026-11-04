import { describe, expect, it } from "vite-plus/test";
import { formatPhotoMetadata, readPhotoMetadata } from "./photo-metadata";

describe("photo shooting information", () => {
  it("formats the compact Camera Raw style information row", () => {
    expect(
      formatPhotoMetadata({
        iso: 100,
        focalLength: 35,
        lensRange: [24, 105],
        aperture: 8,
        exposureTime: 1 / 3,
      }).map(({ value }) => value),
    ).toEqual(["ISO 100", "24–105@35 mm", "f/8", "1/3s"]);
  });

  it("handles prime lenses, fractional apertures, and long exposures", () => {
    expect(
      formatPhotoMetadata({
        iso: 400,
        focalLength: 50,
        lensRange: [50, 50],
        aperture: 2.8,
        exposureTime: 2.5,
      }).map(({ value }) => value),
    ).toEqual(["ISO 400", "50 mm", "f/2.8", "2.5s"]);
    expect(formatPhotoMetadata({ exposureTime: 1 / 125 })[3].value).toBe("1/125s");
    expect(formatPhotoMetadata({ exposureTime: 0.8 })[3].value).toBe("0.8s");
  });

  it("leaves missing and invalid fields empty without inventing camera settings", async () => {
    expect(
      formatPhotoMetadata({
        iso: 0,
        focalLength: NaN,
        aperture: Infinity,
        exposureTime: -1,
      }).map(({ value }) => value),
    ).toEqual(["—", "—", "—", "—"]);
    await expect(readPhotoMetadata(new Uint8Array([0, 1, 2]))).resolves.toEqual({});
  });

  it("reads actual EXIF rational values and zoom lens bounds from TIFF bytes", async () => {
    const bytes = new Uint8Array(148);
    const view = new DataView(bytes.buffer);
    const short = (offset: number, value: number) => view.setUint16(offset, value, true);
    const long = (offset: number, value: number) => view.setUint32(offset, value, true);
    const entry = (offset: number, tag: number, type: number, count: number, value: number) => {
      short(offset, tag);
      short(offset + 2, type);
      long(offset + 4, count);
      long(offset + 8, value);
    };
    const rational = (offset: number, numerator: number, denominator = 1) => {
      long(offset, numerator);
      long(offset + 4, denominator);
    };
    short(0, 0x4949);
    short(2, 42);
    long(4, 8);
    short(8, 1);
    entry(10, 0x8769, 4, 1, 26);
    short(26, 5);
    entry(28, 0x829a, 5, 1, 92);
    entry(40, 0x829d, 5, 1, 100);
    entry(52, 0x8827, 3, 1, 100);
    entry(64, 0x920a, 5, 1, 108);
    entry(76, 0xa432, 5, 4, 116);
    rational(92, 1, 3);
    rational(100, 8);
    rational(108, 35);
    rational(116, 24);
    rational(124, 105);
    rational(132, 4);
    rational(140, 4);

    await expect(readPhotoMetadata(bytes)).resolves.toEqual({
      iso: 100,
      focalLength: 35,
      lensRange: [24, 105],
      aperture: 8,
      exposureTime: 1 / 3,
    });
  });
});
