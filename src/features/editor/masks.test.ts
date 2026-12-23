import { describe, expect, it } from "vite-plus/test";
import { rasterizeMask, type MaskCoverage } from "./mask-coverage";
import { encodeMaskField, maskFieldSampler } from "./mask-field";
import {
  defaultMaskAdjustments,
  defaultMasks,
  sameMasks,
  type MaskSettings,
  type PhotoMask,
} from "./masks";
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
  it("samples range fields with the same bilinear transfer on full views and cropped tiles", () => {
    const fieldWidth = 11;
    const fieldHeight = 7;
    const values = Uint8Array.from(
      { length: fieldWidth * fieldHeight },
      (_, index) => (index * 37 + 19) % 256,
    );
    const field = encodeMaskField(fieldWidth, fieldHeight, values);
    const range: PhotoMask = {
      id: "range-sample",
      name: "范围采样",
      enabled: true,
      inverted: false,
      adjustments: { ...defaultMaskAdjustments, exposure: 1 },
      components: [
        {
          kind: "range",
          source: "luminance",
          operation: "add",
          field,
          min: 0.3,
          max: 0.8,
          feather: 0.15,
        },
      ],
    };
    const transfer = (value: number) => {
      const smooth = (n: number) => {
        const t = Math.max(0, Math.min(1, n));
        return t * t * (3 - 2 * t);
      };
      return Math.min(smooth((value - 0.3 + 0.15) / 0.15), smooth((0.8 + 0.15 - value) / 0.15));
    };
    const sampler = maskFieldSampler(field, transfer);
    const fullSize: [number, number] = [23, 17];
    const full = rasterizeMask(range, { width: fullSize[0], height: fullSize[1] });
    for (let y = 0; y < fullSize[1]; y++)
      for (let x = 0; x < fullSize[0]; x++) {
        const expected = Math.round(
          255 * sampler((x + 0.5) / fullSize[0], (y + 0.5) / fullSize[1]),
        );
        expect(coverageAt(full, x, y)).toBe(expected);
      }
    const origin: [number, number] = [7, 4];
    const tile = rasterizeMask(range, {
      width: 9,
      height: 6,
      origin,
      fullSize,
    });
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 9; x++) {
        const expected = Math.round(
          255 * sampler((x + 0.5 + origin[0]) / fullSize[0], (y + 0.5 + origin[1]) / fullSize[1]),
        );
        expect(coverageAt(tile, x, y)).toBe(expected);
      }
  });

  it("compares masks structurally, including copied field data and brush points", () => {
    const field = encodeMaskField(
      6,
      4,
      Uint8Array.from({ length: 24 }, (_, index) => index * 9),
    );
    const base: MaskSettings = {
      items: [
        {
          id: "compare",
          name: "比较",
          enabled: true,
          inverted: false,
          adjustments: { ...defaultMaskAdjustments, exposure: 1.2 },
          components: [
            {
              kind: "range",
              source: "luminance",
              operation: "add",
              field,
              min: 0.2,
              max: 0.8,
              feather: 0.1,
            },
            {
              kind: "brush",
              operation: "add",
              radius: 0.02,
              feather: 0.5,
              points: [
                { x: 0.2, y: 0.3 },
                { x: 0.4, y: 0.5 },
              ],
            },
          ],
        },
      ],
    };
    const range = base.items[0].components[0];
    const brushComponent = base.items[0].components[1];
    if (range.kind !== "range" || brushComponent.kind !== "brush")
      throw new Error("测试蒙版组件类型错误");
    const copied: MaskSettings = {
      items: [
        {
          ...base.items[0],
          adjustments: { ...base.items[0].adjustments },
          components: [
            { ...range, field: { ...range.field } },
            { ...brushComponent, points: brushComponent.points.map((point) => ({ ...point })) },
          ],
        },
      ],
    };
    expect(sameMasks(base, copied)).toBe(true);
    expect(
      sameMasks(base, {
        items: [
          {
            ...base.items[0],
            components: [{ ...range, max: 0.7 }, brushComponent],
          },
        ],
      }),
    ).toBe(false);
    const changedField = encodeMaskField(
      6,
      4,
      Uint8Array.from({ length: 24 }, () => 1),
    );
    expect(
      sameMasks(base, {
        items: [
          {
            ...base.items[0],
            components: [{ ...range, field: changedField }, brushComponent],
          },
        ],
      }),
    ).toBe(false);
  });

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
