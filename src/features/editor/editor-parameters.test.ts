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
import type { ProjectPhoto } from "@/features/projects/types";
import { workspaceSnapshot } from "@/features/projects/photo-storage";
const parsed = {
  whiteBalance: { ...reference.whiteBalance, asShotTemperatureKelvin: 4786, asShotTint: 50.2 },
};
const raw: ProjectPhoto = {
  id: "sony",
  assetId: "sony-original",
  name: "original.ARW",
  isRaw: true,
};

describe("component-based photo editor state", () => {
  it("initializes distinct per-photo defaults and never invents missing RAW white balance", () => {
    const pending = createPhotoEditorState(raw);
    expect(pending.defaults.color).toMatchObject({
      temperature: null,
      tint: null,
      temperatureScale: "kelvin",
    });
    const a = createPhotoEditorState(raw, parsed);
    const b = createPhotoEditorState(
      { ...raw, id: "nikon", assetId: "nikon-original" },
      { whiteBalance: { ...parsed.whiteBalance, asShotTemperatureKelvin: 6200, asShotTint: -8 } },
    );
    expect(a.values.color).toMatchObject({
      whiteBalance: "as-shot",
      temperature: 4786,
      tint: 50.2,
    });
    expect(b.values.color).toMatchObject({ temperature: 6200, tint: -8 });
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
    expect(applied.photo.editorState.defaults.color.tint).toBe(50.2);
    expect(applied.photo.adjustments.tintAbsolute).toBe(25);
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values.color.tint).toBe(50.2);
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
    expect(initialized.photo.editorState.defaults.color.tint).toBe(50.2);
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
