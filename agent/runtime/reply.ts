import { setTimeout } from "node:timers/promises";
import type { AgentReply, AgentSendRequest } from "@rawer/shared";
import { getConversation } from "./conversations.ts";

export async function streamReply(
  request: AgentSendRequest,
  onChunk: (text: string) => void,
): Promise<AgentReply> {
  const conversation = getConversation(request);
  const chunks = [
    "这是 Node Agent 返回的**模拟回答**。\n\n",
    "建议先调整白平衡，让画面偏暖；",
    "再降低高光，保留亮部细节；",
    "最后适当降低饱和度，营造柔和的胶片感。\n\n",
    "当前未调用模型 API。",
  ];
  for (const chunk of chunks) {
    await setTimeout(100);
    onChunk(chunk);
  }
  return {
    type: "completed",
    requestId: request.requestId,
    conversationId: request.conversationId,
    messageCount: ++conversation.messageCount,
    text: chunks.join(""),
    model: { providerId: "mock", accountId: "mock", modelId: "模拟回答" },
  };
}
