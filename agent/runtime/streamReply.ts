import type { AgentConnection, AgentGenerateRequest, AgentReply } from "@rawer/shared";
import { updateRawer } from "../agents/rawer.ts";
import { getConversation } from "./conversations.ts";
import { modelInput } from "./input.ts";
import { createModelRunner } from "./modelRunner.ts";
import { consumeTextStream } from "./textStream.ts";

function completedReply(
  request: AgentGenerateRequest["request"],
  conversation: ReturnType<typeof getConversation>,
  output: string | undefined,
): AgentReply {
  const text = output?.trim();
  if (!text) throw new Error("模型未返回文本");
  return {
    type: "completed",
    requestId: request.requestId,
    conversationId: request.conversationId,
    messageCount: ++conversation.messageCount,
    text,
    model: request.model,
  };
}

export async function streamReply(
  request: AgentGenerateRequest["request"],
  connection: AgentConnection,
  onChunk: (text: string) => void,
): Promise<AgentReply> {
  const conversation = getConversation(request);
  updateRawer(conversation.agent, request);
  const result = await createModelRunner(connection).run(conversation.agent, modelInput(request), {
    session: conversation.session,
    stream: true,
    signal: AbortSignal.timeout(120_000),
  });
  await consumeTextStream(
    result.toTextStream({ compatibleWithNodeStreams: true }),
    result.completed,
    onChunk,
  );
  return completedReply(request, conversation, result.finalOutput);
}
