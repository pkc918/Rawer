import type {
  AgentDelivery,
  AgentReply,
  AgentReceipt,
  AgentSendRequest,
} from "../../../shared/agent-protocol";

export function parseAgentReply(reply: unknown, request: AgentSendRequest): AgentDelivery {
  if (
    !reply ||
    typeof reply !== "object" ||
    !("type" in reply) ||
    !("requestId" in reply) ||
    !("conversationId" in reply) ||
    !("messageCount" in reply) ||
    reply.requestId !== request.requestId ||
    reply.conversationId !== request.conversationId ||
    typeof reply.messageCount !== "number" ||
    !Number.isSafeInteger(reply.messageCount) ||
    reply.messageCount < 1
  ) {
    throw new Error("Agent 返回了无效的回答");
  }
  if (reply.type === "received") {
    if (!("modelCalls" in reply) || reply.modelCalls !== 0) {
      throw new Error("Agent 返回了无效的接收确认");
    }
    return reply as AgentReceipt;
  }
  if (
    reply.type !== "completed" ||
    !("text" in reply) ||
    !("model" in reply) ||
    typeof reply.text !== "string" ||
    !reply.text.trim() ||
    !reply.model ||
    typeof reply.model !== "object" ||
    !("providerId" in reply.model) ||
    !("accountId" in reply.model) ||
    !("modelId" in reply.model) ||
    ![reply.model.providerId, reply.model.accountId, reply.model.modelId].every(
      (id) => typeof id === "string" && id.trim().length > 0,
    )
  ) {
    throw new Error("Agent 返回了无效的回答");
  }
  return reply as AgentReply;
}
