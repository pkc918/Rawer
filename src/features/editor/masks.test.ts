import { describe, expect, it } from "vite-plus/test";
import { rasterizeMask, type MaskCoverage } from "./mask-coverage";
import { defaultMaskAdjustments, defaultMasks, type PhotoMask } from "./masks";
import { renderMasks } from "./mask-renderer";
import {
  applyPhotoParameterEdit,
  createPhotoEditorState,
  updateEditorComponent,
} from "./editor-parameters";
import { createPhotoEditDocument, readPhotoEditDocument } from "./photo-edit-document";

const brush = {
  kind: "brush",
  operation: "subtract",
  radius: 0.08,
  feather: 0,
  points: [
    { x: 0.24, y: 0.5 },
    { x: 0.4, y: 0.5 },
  ],
} as const;
const mask: PhotoMask = {
  id: "test-mask",
  name: "蒙版 1",
  enabled: true,
  inverted: false,
  adjustments: { ...defaultMaskAdjustments, exposure: 2 },
  components: [
    { kind: "linear", operation: "add", start: { x: 0.4, y: 0.1 }, end: { x: 0.7, y: 0.1 } },
    { ...brush, points: [...brush.points] },
    {
      kind: "radial",
      operation: "add",
      feather: 0.5,
      start: { x: 0.7, y: 0.1 },
      end: { x: 0.95, y: 0.5 },
    },
  ],
};

function coverageAt(area: MaskCoverage, x: number, y: number) {
  if (x < area.left || x >= area.right || y < area.top || y >= area.bottom) return 0;
  return area.weights[(y - area.top) * (area.right - area.left) + x - area.left];
}

describe("local photo masks", () => {
  it("combines soft geometry and continuous eraser strokes in source coordinates", () => {
    const size: [number, number] = [160, 80];
    const full = rasterizeMask(mask, { width: size[0], height: size[1] });
    expect(coverageAt(full, 10, 40)).toBe(255);
    expect(coverageAt(full, 50, 40)).toBe(0);
    expect(coverageAt(full, 88, 70)).toBeGreaterThan(0);
    expect(coverageAt(full, 88, 70)).toBeLessThan(255);
    expect(coverageAt(full, 132, 23)).toBe(255);
    expect(coverageAt(full, 132, 60)).toBe(0);
    const tile = rasterizeMask(mask, { width: 80, height: 50, origin: [48, 16], fullSize: size });
    for (let y = 0; y < 50; y++)
      for (let x = 0; x < 80; x++)
        expect(coverageAt(tile, x, y)).toBe(coverageAt(full, x + 48, y + 16));
    const invert = rasterizeMask({ ...mask, inverted: true }, { width: 160, height: 80 });
    expect(coverageAt(invert, 50, 40)).toBe(255);
  });

  it("changes only the covered pixels in a bitmap export, including across stripe boundaries", () => {
    const width = 160,
      height = 160;
    const rgba = new Uint8ClampedArray(width * height * 4).fill(96);
    const getPixel = (x: number, y: number) => rgba[(y * width + x) * 4];
    const context = {
      canvas: { width, height },
      getImageData(x: number, y: number, w: number, h: number) {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < h; i++) {
          const offset = ((y + i) * width + x) * 4;
          data.set(rgba.subarray(offset, offset + w * 4), i * w * 4);
        }
        return { data, width: w, height: h };
      },
      putImageData({ data, width: w, height: h }: ImageData, x: number, y: number) {
        for (let i = 0; i < h; i++)
          rgba.set(data.subarray(i * w * 4, (i + 1) * w * 4), ((y + i) * width + x) * 4);
      },
    } as unknown as CanvasRenderingContext2D;
    renderMasks(context, { items: [mask] });
    expect(getPixel(10, 128)).toBeGreaterThan(96);
    expect(getPixel(10, 128)).toBe(getPixel(10, 127));
    expect(getPixel(50, 80)).toBe(96);
    expect(getPixel(155, 80)).toBe(96);
    expect(rgba[3]).toBe(96);
  });

  it("retains masks through history and document reload, and defaults older documents to empty", () => {
    const photo = { id: "img", name: "photo.png" };
    const initial = createPhotoEditorState(photo);
    const old = JSON.parse(JSON.stringify(createPhotoEditDocument(photo)));
    delete old.editorState.defaults.masks;
    delete old.editorState.values.masks;
    expect(readPhotoEditDocument(photo, old).values.masks).toEqual(defaultMasks);
    const change = updateEditorComponent(initial, "masks", { items: [mask] });
    const saved = applyPhotoParameterEdit(photo, undefined, { type: "parameters", state: change })!;
    const document = createPhotoEditDocument(saved.photo);
    expect(
      readPhotoEditDocument(photo, JSON.parse(JSON.stringify(document))).values.masks.items,
    ).toEqual([mask]);
    const undo = applyPhotoParameterEdit(saved.photo, saved.history, { type: "undo" })!;
    expect(undo.photo.adjustments?.masks).toBeUndefined();
    const redo = applyPhotoParameterEdit(undo.photo, undo.history, { type: "redo" })!;
    expect(redo.photo.adjustments?.masks?.items).toEqual([mask]);
  });
});
