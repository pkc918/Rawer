import { describe, expect, it } from "vite-plus/test";
import { defaultCrop, hasCrop, validateCrop, dragCrop, setCropAspect } from "./crop";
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
      { angle: 46 },
      { aspect: Infinity },
    ])
      expect(() => validateCrop({ ...defaultCrop, ...patch })).toThrow("裁剪");
    expect(hasCrop()).toBe(false);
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
