import type { AgentParameterChanges, AgentReply } from "@rawer/shared";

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
} as const satisfies Record<keyof AgentParameterChanges, keyof AgentReply>;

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
