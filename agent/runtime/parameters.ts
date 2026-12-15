import {
  orientedAspect,
  type AgentParameterChanges,
  type AgentPhotoSnapshot,
  type AgentReply,
} from "@rawer/shared";
import type { ToolContext } from "../tools/context.ts";

const replyFields = {
  light: "lightChanges",
  color: "colorChanges",
  effects: "effectsChanges",
  curves: "curveChanges",
  mixer: "mixerChanges",
  grading: "gradingChanges",
  details: "detailChanges",
  optics: "opticsChanges",
  lensBlur: "lensBlurChanges",
  calibration: "calibrationChanges",
  crop: "cropChanges",
  geometry: "geometryChanges",
  removal: "removalChanges",
  maskOperations: "maskChanges",
} as const satisfies Record<keyof AgentParameterChanges, keyof AgentReply>;

export function createToolContext(photo?: AgentPhotoSnapshot): ToolContext {
  const context: ToolContext = { parameters: { light: {} } };
  if (photo) setPhotoPreview(context, photo);
  return context;
}

export function setPhotoPreview(context: ToolContext, photo: AgentPhotoSnapshot): void {
  context.photo = photo;
  const crop = photo.renderedCrop ?? photo.parameters.crop;
  const sourceAspect =
    photo.sourceAspect ??
    orientedAspect(
      photo.geometry,
      (photo.image.width * crop.height) / (photo.image.height * crop.width),
    );
  context.sourceAspect =
    Number.isFinite(sourceAspect) && sourceAspect > 0 ? sourceAspect : undefined;
  context.framingCommands = undefined;
}

/** 预览和最终响应共用同一份非空变更，忽略工具上下文中的初始空对象。 */
export function collectParameterChanges(parameters: AgentParameterChanges): AgentParameterChanges {
  return Object.fromEntries(
    Object.entries(parameters).filter(([, value]) => value && Object.keys(value).length > 0),
  );
}

/** 将组件名转换为现有响应协议的字段名。 */
export function toReplyChanges(
  changes: AgentParameterChanges,
): Pick<AgentReply, (typeof replyFields)[keyof typeof replyFields]> {
  return Object.fromEntries(
    Object.entries(changes).map(([component, value]) => [
      replyFields[component as keyof AgentParameterChanges],
      value,
    ]),
  );
}
