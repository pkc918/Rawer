import { describe, expect, it } from "vite-plus/test";
import {
  cropAngleFromDial,
  defaultCrop,
  dialAngle,
  hasCrop,
  normalizeCropAngle,
  validateCrop,
  dragCrop,
  setCropAspect,
  fitCropRotation,
  cropFitsImage,
  rotateCropPoint,
  straightenAngle,
} from "./crop";
import {
  applyPhotoParameterEdit,
  attachPhotoEditorState,
  updateEditorComponent,
} from "./editor-parameters";
import { createPhotoEditDocument, readPhotoEditDocument } from "./photo-edit-document";

describe("non-destructive crop parameters", () => {
  it("rejects invalid and out-of-bounds coordinates", () => {
    for (const patch of [
      { x: -0.1 },
      { width: 0 },
      { height: NaN },
      { x: 0.5 },
      { angle: 181 },
      { aspect: Infinity },
    ])
      expect(() => validateCrop({ ...defaultCrop, ...patch })).toThrow("裁剪");
    expect(hasCrop()).toBe(false);
  });
  it("maps the full dial turn without a jump between 0 and 360", () => {
    expect(dialAngle(0)).toBe(0);
    expect(dialAngle(-0.1)).toBe(359.9);
    expect(dialAngle(-90)).toBe(270);
    expect(dialAngle(180)).toBe(180);
    expect(cropAngleFromDial(0)).toBe(0);
    expect(cropAngleFromDial(180)).toBe(180);
    expect(cropAngleFromDial(180.1)).toBeCloseTo(-179.9);
    expect(cropAngleFromDial(359.9)).toBeCloseTo(-0.1);
    expect(normalizeCropAngle(360)).toBe(0);
    expect(normalizeCropAngle(-360)).toBe(0);
  });
  it("persists crop independently and supports undo, redo and reset", () => {
    const photo = attachPhotoEditorState({ id: "jpg", name: "photo.jpg" });
    const crop = { ...defaultCrop, x: 0.2, width: 0.6 };
    const state = updateEditorComponent(photo.editorState!, "crop", crop);
    const edit = applyPhotoParameterEdit(photo, undefined, { type: "parameters", state })!;
    const reopened = readPhotoEditDocument(
      photo,
      JSON.parse(JSON.stringify(createPhotoEditDocument(edit.photo))),
    );
    expect(reopened.values.crop).toEqual(crop);
    expect(reopened.defaults.crop).toEqual(defaultCrop);
    const undo = applyPhotoParameterEdit(edit.photo, edit.history, { type: "undo" })!;
    expect(undo.photo.adjustments.crop).toEqual(defaultCrop);
    const redo = applyPhotoParameterEdit(undo.photo, undo.history, { type: "redo" })!;
    expect(redo.photo.adjustments.crop).toEqual(crop);
    expect(
      applyPhotoParameterEdit(redo.photo, redo.history, { type: "reset" })!.photo.adjustments.crop,
    ).toEqual(defaultCrop);
  });
  it("migrates existing structured sidecars without losing other edits", () => {
    const photo = { id: "legacy", name: "old.jpg" };
    const doc = JSON.parse(JSON.stringify(createPhotoEditDocument(photo)));
    delete doc.editorState.defaults.crop;
    delete doc.editorState.values.crop;
    doc.editorState.values.light.exposure = 1;
    const state = readPhotoEditDocument(photo, doc);
    expect(state.values.crop).toEqual(defaultCrop);
    expect(state.values.light.exposure).toBe(1);
  });
});

describe("crop gestures", () => {
  it("clamps movement and every handle without inverting the rectangle", () => {
    const base = { ...defaultCrop, x: 0.2, y: 0.2, width: 0.6, height: 0.6 };
    expect(dragCrop(base, "move", 2, -2)).toMatchObject({ x: 0.4, y: 0 });
    for (const handle of ["n", "s", "e", "w", "nw", "ne", "sw", "se"] as const) {
      for (const delta of [-2, 2]) validateCrop(dragCrop(base, handle, delta, delta));
    }
    const resized = dragCrop(base, "nw", 0.1, 0.1);
    expect(resized.x + resized.width).toBeCloseTo(0.8);
    expect(resized.y + resized.height).toBeCloseTo(0.8);
  });
});

describe("pixel aspect ratios", () => {
  it("switches landscape and portrait without repeatedly shrinking a bounded crop", () => {
    const base = { ...defaultCrop, x: 0.3, y: 0.2, width: 0.4, height: 0.6 };
    const landscape = setCropAspect(base, 1.5, 1.5);
    const portrait = setCropAspect(landscape, 1 / 1.5, 1.5);
    const restored = setCropAspect(portrait, 1.5, 1.5);
    expect(restored.width).toBeCloseTo(landscape.width);
    expect(restored.height).toBeCloseTo(landscape.height);
  });
  it("accounts for source aspect and preserves the opposite corner during constrained resize", () => {
    const square = setCropAspect({ ...defaultCrop }, 1, 1.5);
    expect((square.width * 1.5) / square.height).toBeCloseTo(1);
    for (const handle of ["n", "s", "e", "w", "nw", "ne", "sw", "se"] as const) {
      for (const delta of [-2, 0.1, 2]) {
        const next = dragCrop(square, handle, delta, delta, 1.5);
        validateCrop(next);
        expect((next.width * 1.5) / next.height).toBeCloseTo(1);
      }
    }
    const next = dragCrop(square, "nw", 0.1, 0.2, 1.5);
    expect(next.x + next.width).toBeCloseTo(square.x + square.width);
    expect(next.y + next.height).toBeCloseTo(square.y + square.height);
    expect(setCropAspect(square, null, 1.5).locked).toBe(false);
  });
});

describe("rotation and straightening", () => {
  it("keeps a usable crop through quarter turns on landscape and portrait sources", () => {
    for (const imageAspect of [2 / 3, 1, 1.5, 3]) {
      for (const angle of [-180, -90, 0, 90, 180]) {
        const rotated = fitCropRotation({ ...defaultCrop }, angle, imageAspect);
        validateCrop(rotated);
        expect(cropFitsImage(rotated, imageAspect)).toBe(true);
        expect(rotated.width).toBeGreaterThan(0.3);
        expect(rotated.height).toBeGreaterThan(0.3);
      }
    }
  });
  it("slides movement along rotated bounds without dropping the secondary axis", () => {
    const base = fitCropRotation(
      { ...defaultCrop, x: 0.2, y: 0.3, width: 0.4, height: 0.4 },
      45,
      1.5,
    );
    const moved = dragCrop(base, "move", 0.05, 0.5, 1.5);
    expect(moved.x - base.x).toBeCloseTo(0.05);
    expect(moved.y - base.y).toBeGreaterThan(0.1);
    validateCrop(moved);
    expect(cropFitsImage(moved, 1.5)).toBe(true);
  });
  it("constrains every crop corner and every drag after rotation on landscape and portrait sources", () => {
    for (const imageAspect of [2 / 3, 1, 1.5, 3])
      for (const angle of [-45, -20, 0, 20, 45]) {
        const base = fitCropRotation(
          setCropAspect({ ...defaultCrop }, 1, imageAspect),
          angle,
          imageAspect,
        );
        validateCrop(base);
        expect(cropFitsImage(base, imageAspect)).toBe(true);
        for (const handle of ["move", "n", "s", "e", "w", "nw", "ne", "sw", "se"] as const)
          for (const dx of [-1, 0.1, 1]) {
            const next = dragCrop(base, handle, dx, -dx, imageAspect);
            validateCrop(next);
            expect(cropFitsImage(next, imageAspect)).toBe(true);
            expect((next.width * imageAspect) / next.height).toBeCloseTo(1);
          }
      }
  });
  it("maps points to and from the rotated canvas and straightens the closest axis", () => {
    const point = { x: 0.2, y: 0.6 };
    const rotated = rotateCropPoint(point, 30, 1.5);
    const restored = rotateCropPoint(rotated, -30, 1.5);
    expect(restored.x).toBeCloseTo(point.x);
    expect(restored.y).toBeCloseTo(point.y);
    expect(straightenAngle({ x: 0, y: 0 }, { x: 1, y: 0.15 }, 1.5)).toBeCloseTo(
      (-Math.atan(0.1) * 180) / Math.PI,
    );
    expect(straightenAngle({ x: 0.5, y: 0 }, { x: 0.5, y: 1 }, 1.5)).toBeCloseTo(0);
    expect(straightenAngle({ x: 1, y: 0.15 }, { x: 0, y: 0 }, 1.5)).toBeCloseTo(
      (-Math.atan(0.1) * 180) / Math.PI,
    );
  });
});
