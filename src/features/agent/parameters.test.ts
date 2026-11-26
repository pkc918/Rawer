import { expect, it } from "vite-plus/test";
import { prepareAgentParameterChanges } from "./parameters";
import {
  applyPhotoParameterEdit,
  attachPhotoEditorState,
} from "@/features/editor/editor-parameters";
import { linearCurve } from "@rawer/shared";

it.each([false, true])(
  "preserves latest calibration primaries and supports atomic undo (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({ id: "p", name: "photo", isRaw });
    const changes = prepareAgentParameterChanges(
      { lightChanges: { exposure: 1 }, calibrationChanges: { shadowTint: 0, redSaturation: -20 } },
      photo,
    );
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: { calibration: { enabled: false, shadowTint: 8, redHue: 20, blueHue: 10 } },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    expect(applied.photo.editorState.values.calibration).toEqual({
      ...manual.photo.editorState.values.calibration,
      shadowTint: 0,
      redSaturation: -20,
    });
    expect(applied.photo.adjustments.exposure).toBe(1);
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    expect(
      applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!.photo.editorState
        .values,
    ).toEqual(applied.photo.editorState.values);
  },
);

it.each([false, true])(
  "retains depth resources and latest blur controls with atomic undo (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({ id: "p", name: "photo", isRaw });
    const changes = prepareAgentParameterChanges(
      {
        lightChanges: { exposure: 1 },
        lensBlurChanges: { amount: 40, focusNear: 10, focusFar: 60 },
      },
      photo,
    );
    const depthMap = { width: 2, height: 2, values: [0, 0.5, 0.5, 1] };
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: {
        lensBlur: {
          enabled: false,
          source: "map",
          depthMap,
          centerX: 70,
          shape: "ring",
          strokes: [{ mode: "blur", size: 10, feather: 50, points: [{ x: 0, y: 1 }] }],
        },
      },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    expect(applied.photo.editorState.values.lensBlur).toEqual({
      ...manual.photo.editorState.values.lensBlur,
      amount: 40,
      focusNear: 10,
      focusFar: 60,
    });
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    expect(
      applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!.photo.editorState
        .values,
    ).toEqual(applied.photo.editorState.values);
  },
);

it.each([false, true])(
  "preserves optics profile and latest axes with atomic undo (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({ id: "p", name: "photo", isRaw });
    const changes = prepareAgentParameterChanges(
      { lightChanges: { exposure: 1 }, opticsChanges: { distortion: -10, removeAberration: true } },
      photo,
    );
    const profile = {
      name: "test",
      make: "test",
      model: "test",
      distortion: [0, 0, 0] as [number, number, number],
      vignette: [0, 0, 0] as [number, number, number],
      aberration: [0, 0] as [number, number],
    };
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: { optics: { enabled: false, profileEnabled: true, profile, vignette: 20 } },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    expect(applied.photo.editorState.values.optics).toEqual({
      ...manual.photo.editorState.values.optics,
      distortion: -10,
      removeAberration: true,
    });
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    expect(
      applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!.photo.editorState
        .values,
    ).toEqual(applied.photo.editorState.values);
  },
);

it.each([false, true])(
  "preserves latest detail controls and disabled processing (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({ id: "p", name: "photo", isRaw });
    const changes = prepareAgentParameterChanges(
      { lightChanges: { exposure: 1 }, detailChanges: { sharpening: 35, masking: 0 } },
      photo,
    );
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: { details: { enabled: false, noiseEnabled: false, radius: 2, luminanceNoise: 25 } },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    expect(applied.photo.editorState.values.details).toEqual({
      ...manual.photo.editorState.values.details,
      sharpening: 35,
      masking: 0,
    });
    expect(applied.photo.adjustments.exposure).toBe(1);
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    expect(
      applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!.photo.editorState
        .values,
    ).toEqual(applied.photo.editorState.values);
  },
);

it.each([false, true])(
  "preserves latest grading axes and supports atomic undo (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({ id: "p", name: "photo", isRaw });
    const changes = prepareAgentParameterChanges(
      {
        lightChanges: { exposure: 1 },
        gradingChanges: { shadows: { saturation: 0 }, enabled: false },
      },
      photo,
    );
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: {
        grading: { shadows: { hue: 210, saturation: 30 }, highlights: { luminance: 20 } },
      },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    expect(applied.photo.editorState.values.grading).toEqual({
      ...manual.photo.editorState.values.grading,
      enabled: false,
      shadows: { ...manual.photo.editorState.values.grading.shadows, saturation: 0 },
    });
    expect(applied.photo.adjustments.exposure).toBe(1);
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    expect(
      applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!.photo.editorState
        .values,
    ).toEqual(applied.photo.editorState.values);
  },
);

it.each([false, true])(
  "merges mixer axes into the latest values without enabling and supports undo (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({
      id: "photo",
      name: isRaw ? "photo.ARW" : "photo.jpg",
      isRaw,
    });
    const red = { saturation: -30 };
    const changes = prepareAgentParameterChanges(
      {
        lightChanges: { exposure: 0.3 },
        colorChanges: { saturation: -10 },
        effectsChanges: { grain: 20 },
        curveChanges: { refineSaturation: 50 },
        mixerChanges: { red },
      },
      photo,
    );
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: {
        mixer: { enabled: false, red: { hue: 12, luminance: 15 }, blue: { saturation: 25 } },
      },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    const expected = {
      ...manual.photo.editorState.values.mixer,
      red: { hue: 12, saturation: -30, luminance: 15 },
    };
    expect(applied.photo.editorState.values.mixer).toEqual(expected);
    expect(applied.photo.adjustments).toMatchObject({
      exposure: 0.3,
      saturation: -10,
      grain: 20,
      curves: { refineSaturation: 50 },
      mixer: expected,
    });
    red.saturation = 99;
    expect(applied.photo.editorState.values.mixer.red.saturation).toBe(-30);
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    const redone = applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!;
    expect(redone.photo.editorState.values).toEqual(applied.photo.editorState.values);
    const enabled = applyPhotoParameterEdit(redone.photo, redone.history, {
      type: "agent",
      changes: { mixer: { enabled: true } },
    })!;
    expect(enabled.photo.editorState.values.mixer).toEqual({ ...expected, enabled: true });
    const reset = applyPhotoParameterEdit(enabled.photo, enabled.history, {
      type: "agent",
      changes: { mixer: { red: { hue: 0, saturation: 0, luminance: 0 } } },
    })!;
    expect(reset.photo.editorState.values).toEqual({
      ...enabled.photo.editorState.values,
      mixer: { ...expected, enabled: true, red: { hue: 0, saturation: 0, luminance: 0 } },
    });
  },
);

it.each([false, true])(
  "merges curve channels and regions with the latest values in one undoable edit (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({
      id: "photo",
      name: isRaw ? "photo.ARW" : "photo.jpg",
      isRaw,
    });
    const points = [
      { x: 0, y: 10 },
      { x: 128, y: 150 },
      { x: 255, y: 245 },
    ];
    const changes = prepareAgentParameterChanges(
      {
        lightChanges: { exposure: 0.3 },
        colorChanges: { saturation: -10 },
        effectsChanges: { grain: 20 },
        curveChanges: { rgb: points, parametric: { lights: 30 }, refineSaturation: 50 },
      },
      photo,
    );
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: {
        curves: {
          red: [
            { x: 0, y: 0 },
            { x: 255, y: 240 },
          ],
          parametric: { shadows: -25, splits: [32, 128, 224] },
        },
      },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    const expected = {
      ...manual.photo.editorState.values.curves,
      rgb: structuredClone(points),
      parametric: { ...manual.photo.editorState.values.curves.parametric, lights: 30 },
      refineSaturation: 50,
    };
    expect(applied.photo.editorState.values.curves).toEqual(expected);
    expect(applied.photo.adjustments).toMatchObject({
      exposure: 0.3,
      saturation: -10,
      grain: 20,
      curves: expected,
    });
    points[0].y = 99;
    expect(applied.photo.editorState.values.curves.rgb[0].y).toBe(10);
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    const redone = applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!;
    expect(redone.photo.editorState.values).toEqual(applied.photo.editorState.values);
    const reset = applyPhotoParameterEdit(redone.photo, redone.history, {
      type: "agent",
      changes: { curves: { rgb: linearCurve() } },
    })!;
    expect(reset.photo.editorState.values).toEqual({
      ...applied.photo.editorState.values,
      curves: { ...expected, rgb: linearCurve() },
    });
  },
);

it("applies light and color to the latest photo values in one undoable edit", () => {
  const photo = attachPhotoEditorState({ id: "photo", name: "photo.jpg", isRaw: false });
  const changes = prepareAgentParameterChanges(
    { lightChanges: { exposure: 0.3 }, colorChanges: { temperature: 20, vibrance: 15 } },
    photo,
  );
  // A manual edit made while the model is running must survive its reply.
  const manual = applyPhotoParameterEdit(photo, undefined, {
    type: "agent",
    changes: { color: { saturation: -12, tint: 8 } },
  })!;
  const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
    type: "agent",
    changes,
  })!;
  expect(applied.photo.editorState.values.color).toMatchObject({
    temperature: 20,
    tint: 8,
    saturation: -12,
    vibrance: 15,
    whiteBalance: "custom",
  });
  expect(applied.photo.adjustments).toMatchObject({
    exposure: 0.3,
    temperature: 20,
    tint: 8,
    saturation: -12,
    vibrance: 15,
  });
  const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
  expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
  const redone = applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!;
  expect(redone.photo.editorState.values).toEqual(applied.photo.editorState.values);
});

it("uses explicit RAW units and resets only white balance", () => {
  const photo = attachPhotoEditorState({ id: "raw", name: "photo.ARW", isRaw: true });
  const changes = prepareAgentParameterChanges(
    { colorChanges: { temperatureKelvin: 5300, tintAbsolute: 25, saturation: -10 } },
    photo,
  );
  const applied = applyPhotoParameterEdit(photo, undefined, { type: "agent", changes })!;
  expect(applied.photo.adjustments).toMatchObject({
    temperatureKelvin: 5300,
    tintAbsolute: 25,
    saturation: -10,
  });
  const reset = applyPhotoParameterEdit(applied.photo, applied.history, {
    type: "agent",
    changes: { color: { resetWhiteBalance: true } },
  })!;
  expect(reset.photo.editorState.values.color).toEqual({
    ...photo.editorState!.defaults.color,
    saturation: -10,
    legacyWhiteBalance: undefined,
  });
  expect(reset.photo.adjustments.temperatureKelvin).toBeUndefined();
  expect(reset.photo.adjustments.tintAbsolute).toBeUndefined();
  expect(() => prepareAgentParameterChanges({ colorChanges: { temperature: 20 } }, photo)).toThrow(
    /单位/,
  );
  expect(() =>
    prepareAgentParameterChanges(
      { colorChanges: { temperatureKelvin: 5300 } },
      { id: "jpg", name: "photo.jpg", isRaw: false },
    ),
  ).toThrow(/单位/);
});

it("preserves legacy RAW white balance for saturation edits and can reset before setting a new temperature", () => {
  const photo = attachPhotoEditorState({
    id: "raw",
    name: "photo.ARW",
    isRaw: true,
    adjustments: { exposure: 0, contrast: 0, saturation: 0, temperature: 20, tint: 8 },
  });
  const saturated = applyPhotoParameterEdit(photo, undefined, {
    type: "agent",
    changes: { color: { saturation: 10 } },
  })!;
  expect(saturated.photo.adjustments).toMatchObject({ temperature: 20, tint: 8, saturation: 10 });
  const edited = applyPhotoParameterEdit(saturated.photo, saturated.history, {
    type: "agent",
    changes: { color: { resetWhiteBalance: true, temperatureKelvin: 6000 } },
  })!;
  expect(edited.photo.adjustments).toMatchObject({
    temperature: 0,
    tint: 0,
    temperatureKelvin: 6000,
    saturation: 10,
  });
  expect(edited.photo.adjustments.tintAbsolute).toBeUndefined();
});

it.each([false, true])(
  "applies effects to the latest values with one undo for all tools (raw: %s)",
  (isRaw) => {
    const photo = attachPhotoEditorState({
      id: "photo",
      name: isRaw ? "photo.ARW" : "photo.jpg",
      isRaw,
    });
    const changes = prepareAgentParameterChanges(
      {
        lightChanges: { exposure: 0.3 },
        colorChanges: { saturation: -10 },
        effectsChanges: { texture: 15, grain: 0 },
      },
      photo,
    );
    const manual = applyPhotoParameterEdit(photo, undefined, {
      type: "agent",
      changes: { effects: { clarity: 20, grain: 30, grainSize: 70, grainRoughness: 60 } },
    })!;
    const applied = applyPhotoParameterEdit(manual.photo, manual.history, {
      type: "agent",
      changes,
    })!;
    expect(applied.photo.editorState.values.effects).toEqual({
      ...manual.photo.editorState.values.effects,
      texture: 15,
      grain: 0,
    });
    expect(applied.photo.adjustments).toMatchObject({
      exposure: 0.3,
      saturation: -10,
      texture: 15,
      clarity: 20,
      grain: 0,
      grainSize: 70,
      grainRoughness: 60,
    });
    const undone = applyPhotoParameterEdit(applied.photo, applied.history, { type: "undo" })!;
    expect(undone.photo.editorState.values).toEqual(manual.photo.editorState.values);
    const redone = applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!;
    expect(redone.photo.editorState.values).toEqual(applied.photo.editorState.values);
    const enabled = applyPhotoParameterEdit(redone.photo, redone.history, {
      type: "agent",
      changes: { effects: { grain: 20 } },
    })!;
    expect(enabled.photo.adjustments).toMatchObject({
      grain: 20,
      grainSize: 70,
      grainRoughness: 60,
    });
  },
);
