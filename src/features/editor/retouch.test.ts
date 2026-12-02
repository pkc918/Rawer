import { describe, expect, it } from "vite-plus/test";
import { detectDust } from "./retouch-dust";
import { dustStroke, emptyRetouch } from "./retouch";
import { createPhotoEditDocument, readPhotoEditDocument } from "./photo-edit-document";
import {
  applyPhotoParameterEdit,
  createPhotoEditorState,
  updateEditorComponent,
} from "./editor-parameters";

describe("retouch edits", () => {
  it("loads pre-retouch sidecars and saves both components independently", () => {
    const photo = { id: "photo", name: "photo.jpg" };
    const legacy = createPhotoEditDocument(photo);
    for (const groups of [legacy.editorState.values, legacy.editorState.defaults]) {
      Reflect.deleteProperty(groups, "retouch");
      Reflect.deleteProperty(groups, "blemishes");
    }
    const state = readPhotoEditDocument(photo, legacy);
    expect(state.values.retouch).toEqual(emptyRetouch);
    expect(state.values.blemishes).toEqual(emptyRetouch);

    const manual = { enabled: true, strokes: [dustStroke({ x: 0.1, y: 0.2 }, 0.01)] };
    const dust = { enabled: true, strokes: [dustStroke({ x: 0.4, y: 0.3 }, 0.02)] };
    const first = applyPhotoParameterEdit(photo, undefined, {
      type: "parameters",
      state: updateEditorComponent(state, "retouch", manual),
    })!;
    const second = applyPhotoParameterEdit(first.photo, first.history, {
      type: "parameters",
      state: updateEditorComponent(createPhotoEditorState(first.photo), "blemishes", dust),
    })!;
    const serialized = JSON.parse(JSON.stringify(createPhotoEditDocument(second.photo)));
    const saved = readPhotoEditDocument(photo, serialized);
    expect(saved.values.retouch).toEqual(manual);
    expect(saved.values.blemishes).toEqual(dust);

    const undone = applyPhotoParameterEdit(second.photo, second.history, { type: "undo" })!;
    expect(undone.photo.adjustments?.retouch).toEqual(manual);
    expect(undone.photo.adjustments?.blemishes).toEqual(emptyRetouch);
  });

  it("detects a compact spot while ignoring a solid edge", () => {
    const width = 100;
    const height = 80;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        const value = x < 20 ? 80 : Math.hypot(x - 70, y - 45) <= 2 ? 165 : 204;
        data.set([value, value, value, 255], index);
      }
    }
    const matches = detectDust({ width, height, data, colorSpace: "srgb" });
    expect(matches).toHaveLength(1);
    expect(matches[0].points[0].x).toBeCloseTo(0.7, 1);
    expect(matches[0].points[0].y).toBeCloseTo(0.56, 1);
  });
});
