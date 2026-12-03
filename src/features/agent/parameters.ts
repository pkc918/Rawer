import type { AgentParameterChanges, AgentPhotoParameters, AgentReply } from "@rawer/shared";
import type { ProjectPhoto } from "@/features/projects/types";
import { createPhotoEditorState, type EditorParameters } from "@/features/editor/editor-parameters";
import { applyColorChanges } from "@/features/editor/color-parameters";
import { isAgentRemovalChanges } from "@rawer/shared";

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
    | "removalChanges"
  >,
  photo: ProjectPhoto,
): AgentParameterChanges {
  if (reply.colorChanges) {
    const state = createPhotoEditorState(photo);
    applyColorChanges(state.values.color, state.defaults.color, reply.colorChanges);
  }
  if (reply.removalChanges !== undefined && !isAgentRemovalChanges(reply.removalChanges))
    throw new Error("Agent 返回了无效的移去操作");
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
    removal: reply.removalChanges,
  };
}

/** Retouch strokes are editor-only data. The Agent receives the rendered photo. */
export function encodeAgentPhotoParameters({
  masks: _masks,
  retouch: _retouch,
  blemishes: _blemishes,
  ...values
}: EditorParameters): AgentPhotoParameters {
  return structuredClone(values);
}
