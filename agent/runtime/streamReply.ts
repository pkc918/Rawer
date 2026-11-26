import type { AgentConnection, AgentGenerateRequest, AgentReply } from "@rawer/shared";
import { updateRawer } from "../agents/rawer.ts";
import type { ToolContext } from "../tools/index.ts";
import { getConversation } from "./conversations.ts";
import { modelInput } from "./input.ts";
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
): Promise<AgentReply> {
  const conversation = getConversation(request);
  updateRawer(conversation.agent, request);
  const context: ToolContext = { parameters: { light: {} } };
  const result = await createModelRunner(connection).run(conversation.agent, modelInput(request), {
    context,
    session: conversation.session,
    stream: true,
    signal: AbortSignal.timeout(120_000),
  });
  await consumeTextStream(
    result.toTextStream({ compatibleWithNodeStreams: true }),
    result.completed,
    onChunk,
  );
  return completedReply(request, conversation, context, result.finalOutput);
}
