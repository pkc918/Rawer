import type { PhotoAdjustments } from "@/features/projects/types";
import { defaultAdjustments } from "./editor-state";

export type PhotoEditHistory = {
  past: PhotoAdjustments[];
  present: PhotoAdjustments;
  future: PhotoAdjustments[];
};

export type PhotoEditAction =
  | { type: "adjust"; adjustments: PhotoAdjustments }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset" };

export function createPhotoEditHistory(adjustments = defaultAdjustments): PhotoEditHistory {
  return { past: [], present: { ...adjustments }, future: [] };
}

export function photoEditHistoryReducer(
  history: PhotoEditHistory,
  action: PhotoEditAction,
): PhotoEditHistory {
  if (action.type === "undo") {
    const previous = history.past[history.past.length - 1];
    return previous
      ? {
          past: history.past.slice(0, -1),
          present: previous,
          future: [history.present, ...history.future],
        }
      : history;
  }
  if (action.type === "redo") {
    const next = history.future[0];
    return next
      ? {
          past: [...history.past, history.present],
          present: next,
          future: history.future.slice(1),
        }
      : history;
  }
  const adjustments = action.type === "reset" ? defaultAdjustments : action.adjustments;
  if (
    history.present.exposure === adjustments.exposure &&
    history.present.contrast === adjustments.contrast &&
    history.present.saturation === adjustments.saturation
  )
    return history;
  return {
    past: [...history.past, history.present],
    present: { ...adjustments },
    future: [],
  };
}
