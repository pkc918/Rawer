import { describe, expect, it } from "vite-plus/test";
import { defaultAdjustments } from "./editor-state";
import { createPhotoEditHistory, photoEditHistoryReducer } from "./photo-edit-history";

const exposure = { exposure: 1, contrast: 0, saturation: 0 };
const color = { exposure: 1, contrast: 20, saturation: -10 };

describe("photo editing history", () => {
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
