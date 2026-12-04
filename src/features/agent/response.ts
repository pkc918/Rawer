import { isGradingChanges } from "@rawer/shared";
import { isDetailChanges } from "@rawer/shared";
import { isOpticsChanges } from "@rawer/shared";
import { isLensBlurChanges } from "@rawer/shared";
import { isCalibrationChanges } from "@rawer/shared";
import type { AgentReply, AgentSendRequest } from "@rawer/shared";
import {
  isColorChanges,
  isEffectsChanges,
  isCurveChanges,
  isMixerChanges,
  isCropSettings,
  isGeometrySettings,
  isAgentRemovalChanges,
  isAgentMaskChanges,
} from "@rawer/shared";
import { changeLightAdjustments, type LightChanges } from "@/features/editor/adjustment-commands";

function matchesRequest(value: Record<string, unknown>, request: AgentSendRequest): boolean {
  return value.requestId === request.requestId && value.conversationId === request.conversationId;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

export function parseAgentDelta(value: unknown, request: AgentSendRequest): string | null {
  if (!isRecord(value) || !matchesRequest(value, request)) return null;
  return value.type === "delta" && typeof value.text === "string" ? value.text : null;
}

export function parseAgentReply(value: unknown, request: AgentSendRequest): AgentReply {
  if (!isRecord(value) || !matchesRequest(value, request))
    throw new Error("Agent 返回了无效的回答");
  const model = value.model;
  if (
    value.type !== "completed" ||
    !Number.isSafeInteger(value.messageCount) ||
    Number(value.messageCount) < 1 ||
    typeof value.text !== "string" ||
    !value.text.trim() ||
    !isRecord(model) ||
    ![model.providerId, model.accountId, model.modelId].every(
      (id) => typeof id === "string" && id.trim(),
    )
  ) {
    throw new Error("Agent 返回了无效的回答");
  }
  if (value.lightChanges !== undefined) {
    const changes = value.lightChanges;
    if (
      !isRecord(changes) ||
      Array.isArray(changes) ||
      !Object.keys(changes).length ||
      !Object.values(changes).every((parameter) => typeof parameter === "number")
    ) {
      throw new Error("Agent 返回了无效的亮度参数");
    }
    try {
      changeLightAdjustments(undefined, changes as LightChanges);
    } catch {
      throw new Error("Agent 返回了无效的亮度参数");
    }
  }
  if (value.colorChanges !== undefined && !isColorChanges(value.colorChanges))
    throw new Error("Agent 返回了无效的颜色参数");
  if (value.effectsChanges !== undefined && !isEffectsChanges(value.effectsChanges))
    throw new Error("Agent 返回了无效的效果参数");
  if (value.curveChanges !== undefined && !isCurveChanges(value.curveChanges))
    throw new Error("Agent 返回了无效的曲线参数");
  if (value.mixerChanges !== undefined && !isMixerChanges(value.mixerChanges))
    throw new Error("Agent 返回了无效的混色器参数");
  if (value.gradingChanges !== undefined && !isGradingChanges(value.gradingChanges))
    throw new Error("Agent 返回了无效的颜色分级参数");
  if (value.detailChanges !== undefined && !isDetailChanges(value.detailChanges))
    throw new Error("Agent 返回了无效的细节参数");
  if (value.opticsChanges !== undefined && !isOpticsChanges(value.opticsChanges))
    throw new Error("Agent 返回了无效的光学参数");
  if (value.lensBlurChanges !== undefined && !isLensBlurChanges(value.lensBlurChanges))
    throw new Error("Agent 返回了无效的镜头模糊参数");
  if (value.calibrationChanges !== undefined && !isCalibrationChanges(value.calibrationChanges))
    throw new Error("Agent 返回了无效的校准参数");
  if (value.cropChanges !== undefined && !isCropSettings(value.cropChanges))
    throw new Error("Agent 返回了无效的裁剪参数");
  if (value.geometryChanges !== undefined && !isGeometrySettings(value.geometryChanges))
    throw new Error("Agent 返回了无效的几何参数");
  if (value.removalChanges !== undefined && !isAgentRemovalChanges(value.removalChanges))
    throw new Error("Agent 返回了无效的移去操作");
  if (value.maskChanges !== undefined && !isAgentMaskChanges(value.maskChanges))
    throw new Error("Agent 返回了无效的蒙版操作");
  return value as AgentReply;
}
