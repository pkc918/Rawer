import { describe, expect, it } from "vite-plus/test";
import { defaultAdjustments } from "./editor-state";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";
import { changeEffectsAdjustments } from "./adjustment-commands";

const exposure = { exposure: 1, contrast: 0, saturation: 0 };
const color = { exposure: 1, contrast: 20, saturation: -10 };

describe("photo editing history", () => {
  it("retains effect amounts and grain shape through undo, redo and reset", () => {
    const effects = changeEffectsAdjustments(color, {
      texture: 35,
      grain: 55,
      grainSize: 80,
      grainRoughness: 70,
    });
    const first = photoEditHistoryReducer(createPhotoEditHistory(color), {
      type: "adjust",
      adjustments: effects,
    });
    const second = photoEditHistoryReducer(first, {
      type: "adjust",
      adjustments: changeEffectsAdjustments(effects, { grain: 0 }),
    });
    expect(second.present).toMatchObject({ grain: 0, grainSize: 80, grainRoughness: 70 });
    expect(photoEditHistoryReducer(second, { type: "undo" }).present).toEqual(effects);
    expect(
      photoEditHistoryReducer(photoEditHistoryReducer(second, { type: "undo" }), { type: "redo" })
        .present,
    ).toEqual(second.present);
    const reset = photoEditHistoryReducer(second, { type: "reset" });
    expect(reset.present).toEqual(defaultAdjustments);
    expect(photoEditHistoryReducer(reset, { type: "undo" }).present).toEqual(second.present);
  });
  it("restores edits in order through undo and redo", () => {
    const initial = createPhotoEditHistory();
    const first = photoEditHistoryReducer(initial, { type: "adjust", adjustments: exposure });
    const second = photoEditHistoryReducer(first, { type: "adjust", adjustments: color });
    const undone = photoEditHistoryReducer(second, { type: "undo" });
    expect(undone.present).toEqual(exposure);
    expect(photoEditHistoryReducer(undone, { type: "redo" }).present).toEqual(color);
    expect(photoEditHistoryReducer(undone, { type: "undo" }).present).toEqual(defaultAdjustments);
    expect(initial).toEqual(createPhotoEditHistory());
  });

  it("clears the redo branch after a different edit", () => {
    const first = photoEditHistoryReducer(createPhotoEditHistory(), {
      type: "adjust",
      adjustments: exposure,
    });
    const undone = photoEditHistoryReducer(first, { type: "undo" });
    const branch = photoEditHistoryReducer(undone, { type: "adjust", adjustments: color });
    expect(branch.future).toEqual([]);
    expect(photoEditHistoryReducer(branch, { type: "redo" })).toBe(branch);
  });

  it("makes resetting edited parameters undoable", () => {
    const initial = createPhotoEditHistory(color);
    const reset = photoEditHistoryReducer(initial, { type: "reset" });
    expect(reset.present).toEqual(defaultAdjustments);
    expect(photoEditHistoryReducer(reset, { type: "undo" }).present).toEqual(color);
  });

  it("does not add history entries for unchanged parameters or unavailable actions", () => {
    const initial = createPhotoEditHistory();
    expect(photoEditHistoryReducer(initial, { type: "undo" })).toBe(initial);
    expect(photoEditHistoryReducer(initial, { type: "redo" })).toBe(initial);
    expect(photoEditHistoryReducer(initial, { type: "reset" })).toBe(initial);
    expect(
      photoEditHistoryReducer(initial, {
        type: "adjust",
        adjustments: { ...defaultAdjustments },
      }),
    ).toBe(initial);
  });
});
