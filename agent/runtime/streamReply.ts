import {
  isAgentParameterChanges,
  MAX_AGENT_PREVIEW_ROUNDS,
  type AgentConnection,
  type AgentGenerateRequest,
  type AgentReply,
  type AgentPhotoSnapshot,
  type AgentParameterChanges,
} from "@rawer/shared";
import { updateRawer } from "../agents/rawer.ts";
import type { ToolContext } from "../tools/index.ts";
import { getConversation } from "./conversations.ts";
import { modelInput, photoInput, trimPhotoHistory } from "./input.ts";
import { createModelRunner } from "./modelRunner.ts";
import { consumeTextStream } from "./textStream.ts";

/** 校验最终文本、递增成功消息计数，并将本轮收集的调色变更加入完成响应。 */
function completedReply(
  request: AgentGenerateRequest["request"],
  conversation: ReturnType<typeof getConversation>,
  context: ToolContext,
  output: string | undefined,
): AgentReply {
  const text = output?.trim();
  if (!text) throw new Error("Model returned no text");
  const gradingChanges = context.parameters.grading;
  const detailChanges = context.parameters.details;
  const opticsChanges = context.parameters.optics;
  const lensBlurChanges = context.parameters.lensBlur;
  const calibrationChanges = context.parameters.calibration;
  const lightChanges = context.parameters.light;
  const colorChanges = context.parameters.color;
  const effectsChanges = context.parameters.effects;
  const curveChanges = context.parameters.curves;
  const mixerChanges = context.parameters.mixer;
  return {
    type: "completed",
    requestId: request.requestId,
    conversationId: request.conversationId,
    messageCount: ++conversation.messageCount,
    text,
    model: request.model,
    ...(gradingChanges ? { gradingChanges } : {}),
    ...(detailChanges ? { detailChanges } : {}),
    ...(opticsChanges ? { opticsChanges } : {}),
    ...(lensBlurChanges ? { lensBlurChanges } : {}),
    ...(calibrationChanges ? { calibrationChanges } : {}),
    ...(Object.keys(lightChanges).length > 0 ? { lightChanges } : {}),
    ...(colorChanges ? { colorChanges } : {}),
    ...(effectsChanges ? { effectsChanges } : {}),
    ...(curveChanges ? { curveChanges } : {}),
    ...(mixerChanges ? { mixerChanges } : {}),
  };
}

/** 在已有会话历史上执行本轮请求，转发文本流，并在执行完成后返回文本和参数变更。 */
export async function streamReply(
  request: AgentGenerateRequest["request"],
  connection: AgentConnection,
  onChunk: (text: string) => void,
  preview?: (changes: AgentParameterChanges) => Promise<AgentPhotoSnapshot>,
): Promise<AgentReply> {
  const conversation = getConversation(request);
  updateRawer(conversation.agent, request);
  const context: ToolContext = { parameters: { light: {} } };
  const runner = createModelRunner(connection);
  const settings = { ...conversation.agent.modelSettings };
  const signal = AbortSignal.timeout(180_000);
  let input = modelInput(request);
  let rendered = "{}";
  try {
    for (let round = 0; round <= MAX_AGENT_PREVIEW_ROUNDS; round++) {
      if (request.photo) await trimPhotoHistory(conversation.session);
      conversation.agent.modelSettings = {
        ...settings,
        toolChoice: round === MAX_AGENT_PREVIEW_ROUNDS ? "none" : "auto",
      };
      const result = await runner.run(conversation.agent, input, {
        context,
        session: conversation.session,
        stream: true,
        signal,
        maxTurns: 12,
      });
      await consumeTextStream(
        result.toTextStream({ compatibleWithNodeStreams: true }),
        result.completed,
        onChunk,
      );
      const changes = Object.fromEntries(
        Object.entries(context.parameters).filter(([, v]) => v && Object.keys(v).length),
      );
      const key = JSON.stringify(changes);
      if (!request.photo || key === rendered)
        return completedReply(request, conversation, context, result.finalOutput);
      if (!preview || !isAgentParameterChanges(changes)) throw new Error("Preview unavailable");
      if (round === MAX_AGENT_PREVIEW_ROUNDS) throw new Error("Preview limit exceeded");
      const snapshot = await preview(changes);
      rendered = key;
      input = photoInput(
        snapshot,
        `这是第 ${round + 1} 次调整后的真实效果预览，参数已用于本次渲染。请检查是否符合最初需求。${round + 1 === MAX_AGENT_PREVIEW_ROUNDS ? "已达到调整上限，请直接给出最终结论，不再修改。" : "若无需再调整，直接给出最终结论；如需微调，只修改必要的目标值。"}`,
      );
      onChunk("\n\n");
    }
    throw new Error("Preview limit exceeded");
  } finally {
    conversation.agent.modelSettings = settings;
  }
}
