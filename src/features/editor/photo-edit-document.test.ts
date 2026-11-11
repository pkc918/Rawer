import { describe, expect, it } from "vite-plus/test";
import { createPhotoEditorState, editorParametersToAdjustments } from "./editor-parameters";
import {
  createPhotoEditDocument,
  editorComponentKeys,
  readPhotoEditDocument,
} from "./photo-edit-document";

const photo = { id: "view-id", assetId: "original-id", name: "照片.ARW", isRaw: true };
describe("component sidecar documents", () => {
  it("round-trips component values, switches, defaults and source independently", () => {
    const state = createPhotoEditorState(photo);
    state.values.light.exposure = 0.7;
    state.values.color = {
      ...state.values.color,
      whiteBalance: "custom",
      temperature: 4800,
      tint: 12,
    };
    state.values.effects.grain = 23;
    state.values.mixer.enabled = false;
    state.values.mixer.orange.saturation = -45;
    state.values.details = { ...state.values.details, enabled: false, sharpening: 75 };
    state.values.calibration.enabled = false;
    state.values.calibration.blueHue = -70;
    const document = createPhotoEditDocument({ ...photo, editorState: state });
    const reopened = readPhotoEditDocument(photo, JSON.parse(JSON.stringify(document)));
    expect(reopened).toEqual(state);
    expect(Object.keys(document.editorState.values).sort()).toEqual(
      [...editorComponentKeys].sort(),
    );
    expect(document).not.toHaveProperty("adjustments");
    expect(document.editorState.values).not.toHaveProperty("exposure");
    expect(reopened.defaults.light.exposure).toBe(0);
    expect(reopened.source.assetKey).toBe(photo.assetId);
    expect(editorParametersToAdjustments(reopened.values)).toEqual(
      editorParametersToAdjustments(state.values),
    );
  });
  it("migrates legacy flat edits into the corresponding component groups", () => {
    const document = createPhotoEditDocument({
      ...photo,
      adjustments: {
        exposure: 0.7,
        contrast: 20,
        saturation: -30,
        vibrance: 25,
        texture: 15,
      },
    });
    expect(document.editorState.values.light).toMatchObject({ exposure: 0.7, contrast: 20 });
    expect(document.editorState.values.color).toMatchObject({
      saturation: -30,
      vibrance: 25,
      temperature: null,
    });
    expect(document.editorState.values.effects.texture).toBe(15);
  });
  it("rejects a different original, missing components, or an unknown version", () => {
    const document = createPhotoEditDocument(photo);
    expect(() => readPhotoEditDocument({ ...photo, assetId: "another" }, document)).toThrow(
      "不匹配",
    );
    expect(() =>
      readPhotoEditDocument(photo, { ...document, version: 9 } as unknown as typeof document),
    ).toThrow("版本");
    const broken = JSON.parse(JSON.stringify(document));
    delete broken.editorState.values.color;
    expect(() => readPhotoEditDocument(photo, broken)).toThrow("组件参数");
  });
});
