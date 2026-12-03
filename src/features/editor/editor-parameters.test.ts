import { describe, it, expect } from "vite-plus/test";
import {
  createPhotoEditorState,
  attachPhotoEditorState,
  editorParametersToAdjustments,
  updateEditorComponent,
  updatePhotoEditorState,
  initializePhotoEditor,
  applyPhotoParameterEdit,
} from "./editor-parameters";
import { sameAdjustments } from "./adjustments";
import reference from "../../../src-tauri/crates/rawer-engine/tests/fixtures/gpu-reference.json";
import type { RawParameters } from "./raw-parameters";
import type { ProjectPhoto } from "@/features/projects/types";
import { workspaceSnapshot } from "@/features/projects/photo-storage";
const rawParameters: RawParameters = {
  decoder: "rawer-raw",
  rawWidth: 6048,
  rawHeight: 4024,
  bitDepth: 16,
  whiteBalanceCoefficients: [2.67578125, 1, 2.16796875, null],
  blackLevels: [512],
  whiteLevels: [15360],
  activeArea: [0, 0, 4000, 6000],
  cropArea: [0, 0, 4000, 6000],
  baselineExposure: 0,
  cameraCalibrations: [],
};
const parsed = { whiteBalance: reference.whiteBalance, rawParameters };
const raw: ProjectPhoto = {
  id: "sony",
  assetId: "sony-original",
  name: "original.ARW",
  isRaw: true,
};

describe("component-based photo editor state", () => {
  it("initializes converted as-shot coordinates without applying white balance twice", () => {
    const coordinates = { temperature: 6503.7, tint: 9.77 };
    const converted = { ...parsed, whiteBalance: { ...parsed.whiteBalance, asShot: coordinates } };
    const initialized = initializePhotoEditor(attachPhotoEditorState(raw), converted)!;
    expect(initialized.photo.editorState.defaults.color).toMatchObject(coordinates);
    expect(initialized.photo.editorState.values.color).toMatchObject({
      ...coordinates,
      whiteBalance: "as-shot",
    });
    expect(initialized.photo.adjustments.temperatureKelvin).toBeUndefined();
    expect(initialized.photo.adjustments.tintAbsolute).toBeUndefined();
    const reopened = attachPhotoEditorState(initialized.photo);
    expect(reopened.editorState!.defaults.color).toMatchObject(coordinates);
    expect(initializePhotoEditor(reopened, converted)).toBeUndefined();
    const edited = updateEditorComponent(initialized.photo.editorState, "color", {
      ...initialized.photo.editorState.values.color,
      whiteBalance: "custom",
      temperature: 5300,
    });
    const reparsed = createPhotoEditorState({ ...raw, editorState: edited }, converted);
    expect(reparsed.values.color).toMatchObject({ temperature: 5300, tint: coordinates.tint });
  });
  it("loads old computed defaults and v2 records without losing the photo or explicit edits", () => {
    const saved = createPhotoEditorState(raw, parsed);
    saved.schemaVersion = 1;
    saved.source.whiteBalance = "camera-calibration";
    saved.source.profile = "camera-matched";
    for (const color of [saved.defaults.color, saved.values.color]) {
      color.temperature = 4786;
      color.tint = 50.2;
    }
    expect(createPhotoEditorState({ ...raw, editorState: saved }).values.color).toMatchObject({
      temperature: null,
      tint: null,
    });
    saved.values.color.whiteBalance = "custom";
    saved.values.color.temperature = 5300;
    saved.values.color.tint = 30;
    for (const schemaVersion of [1, 2] as const) {
      saved.schemaVersion = schemaVersion;
      const restored = attachPhotoEditorState({ ...raw, editorState: saved });
      expect(restored.adjustments).toMatchObject({ temperatureKelvin: 5300, tintAbsolute: 30 });
      expect(restored.editorState?.defaults.color).toMatchObject({ temperature: null, tint: null });
    }
  });
  it("retains rawler source values without inferring default Kelvin or Tint", () => {
    const pending = createPhotoEditorState(raw);
    expect(pending.defaults.color).toMatchObject({
      temperature: null,
      tint: null,
      temperatureScale: "kelvin",
    });
    const a = createPhotoEditorState(raw, parsed);
    const b = createPhotoEditorState(
      { ...raw, id: "nikon", assetId: "nikon-original" },
      {
        ...parsed,
        rawParameters: { ...rawParameters, whiteBalanceCoefficients: [1.7, 1, 2.8, null] },
      },
    );
    expect(a.values.color).toMatchObject({
      whiteBalance: "as-shot",
      temperature: null,
      tint: null,
    });
    expect(b.values.color).toMatchObject({ temperature: null, tint: null });
    expect(a.source.rawParameters).toEqual(rawParameters);
    expect(b.source.rawParameters?.whiteBalanceCoefficients).toEqual([1.7, 1, 2.8, null]);
    expect(a.source.profile).toBe("basic");
    expect(Object.keys(a.values)).toEqual([
      "light",
      "color",
      "effects",
      "curves",
      "mixer",
      "grading",
      "details",
      "optics",
      "lensBlur",
      "calibration",
      "crop",
      "masks",
      "retouch",
      "blemishes",
    ]);
    expect(a.defaults.details.radius).toBe(1);
    expect(a.defaults.effects.grainSize).toBe(25);
    expect(a.defaults.curves).not.toBe(a.values.curves);
    expect(editorParametersToAdjustments(a.values).tintAbsolute).toBeUndefined();
  });
  it("keeps parsed defaults immutable through component edits, undo, redo and reset", () => {
    const initial = createPhotoEditorState(raw, parsed);
    const edited = updateEditorComponent(initial, "color", {
      ...initial.values.color,
      whiteBalance: "custom",
      tint: 25,
    });
    const photo = { ...raw, editorState: initial };
    const applied = applyPhotoParameterEdit(photo, undefined, {
      type: "parameters",
      state: edited,
    })!;
    expect(applied.photo.editorState.defaults.color.tint).toBeNull();
    expect(applied.photo.adjustments.tintAbsolute).toBe(25);
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values.color.tint).toBeNull();
    const redone = applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!;
    expect(redone.photo.editorState.values.color.tint).toBe(25);
    const reset = applyPhotoParameterEdit(redone.photo, redone.history, { type: "reset" })!;
    expect(reset.photo.editorState.values).toEqual(initial.defaults);
    expect(reset.photo.adjustments.tintAbsolute).toBeUndefined();
  });
  it("migrates legacy edits losslessly and initializes source defaults without creating an edit", () => {
    const adjustments = { exposure: 0.7, contrast: 12, saturation: -10, temperature: 35, tint: 20 };
    const migrated = attachPhotoEditorState({ ...raw, adjustments });
    expect(sameAdjustments(migrated.adjustments!, adjustments)).toBe(true);
    const initialized = initializePhotoEditor(migrated, parsed)!;
    expect(initialized.photo.editorState.defaults.color.tint).toBeNull();
    expect(sameAdjustments(initialized.photo.adjustments, adjustments)).toBe(true);
    expect(initialized.photo.editorState.values.light.exposure).toBe(0.7);
    const again = initializePhotoEditor(initialized.photo, parsed);
    expect(again).toBeUndefined();
    expect(() =>
      createPhotoEditorState(
        { ...raw, assetId: "different", editorState: initialized.photo.editorState },
        parsed,
      ),
    ).toThrow(/原片/);
  });

  it("applies a partial light edit to the latest values and can undo it", () => {
    const initial = createPhotoEditorState(raw, parsed);
    const state = updateEditorComponent(initial, "light", {
      ...initial.values.light,
      contrast: 12,
    });
    const photo = { ...raw, editorState: state };
    const edited = applyPhotoParameterEdit(photo, undefined, {
      type: "light",
      changes: { exposure: 0.3 },
    })!;
    expect(edited.photo.editorState.values).toEqual({
      ...state.values,
      light: { ...state.values.light, exposure: 0.3 },
    });
    expect(edited.photo.adjustments.exposure).toBe(0.3);
    const undone = applyPhotoParameterEdit(edited.photo, edited.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(state.values);
  });
  it("keeps relative bitmap edits when adapting existing histogram and command handlers", () => {
    const state = createPhotoEditorState({ id: "jpg", isRaw: false });
    const next = updatePhotoEditorState(state, {
      exposure: 0.5,
      contrast: 10,
      saturation: -20,
      temperature: 35,
      tint: -12,
    });
    expect(next.values.color).toMatchObject({
      whiteBalance: "custom",
      temperatureScale: "relative",
      temperature: 35,
      tint: -12,
    });
    expect(editorParametersToAdjustments(next.values)).toMatchObject({
      temperature: 35,
      tint: -12,
    });
  });
  it("persists only the structured source/defaults/values document for migrated photos", () => {
    const photo = attachPhotoEditorState(raw);
    const snapshot = workspaceSnapshot([
      { id: "project", name: "test", createdAt: "now", updatedAt: "now", photos: [photo] },
    ]);
    expect(snapshot[0].photos[0]).not.toHaveProperty("adjustments");
    expect(snapshot[0].photos[0].editorState?.defaults.color.temperature).toBeNull();
    expect(snapshot[0].photos[0].editorState?.source.assetKey).toBe(raw.assetId);
  });
});
