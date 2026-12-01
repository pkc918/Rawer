import type { AgentParameterChanges, AgentReply } from "@rawer/shared";
import type { ProjectPhoto } from "@/features/projects/types";
import { createPhotoEditorState } from "@/features/editor/editor-parameters";
import { applyColorChanges } from "@/features/editor/color-parameters";

/** Validate photo-specific units before handing edits to the state updater. */
export function prepareAgentParameterChanges(
  reply: Pick<
    AgentReply,
    | "gradingChanges"
    | "detailChanges"
    | "opticsChanges"
    | "lensBlurChanges"
    | "calibrationChanges"
    | "lightChanges"
    | "colorChanges"
    | "effectsChanges"
    | "curveChanges"
    | "mixerChanges"
    | "cropChanges"
    | "geometryChanges"
  >,
  photo: ProjectPhoto,
): AgentParameterChanges {
  if (reply.colorChanges) {
    const state = createPhotoEditorState(photo);
    applyColorChanges(state.values.color, state.defaults.color, reply.colorChanges);
  }
  return {
    grading: reply.gradingChanges,
    details: reply.detailChanges,
    optics: reply.opticsChanges,
    lensBlur: reply.lensBlurChanges,
    calibration: reply.calibrationChanges,
    light: reply.lightChanges,
    color: reply.colorChanges,
    effects: reply.effectsChanges,
    curves: reply.curveChanges,
    mixer: reply.mixerChanges,
    crop: reply.cropChanges,
    geometry: reply.geometryChanges,
  };
}
