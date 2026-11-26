import { MemorySession } from "@openai/agents";
import type { AgentGenerateRequest } from "@rawer/shared";
import { createRawer } from "../agents/rawer.ts";

type Conversation = {
  agent: ReturnType<typeof createRawer>;
  session: MemorySession;
  messageCount: number;
  photoId: string;
};

const conversations = new Map<string, Conversation>();

/** 按会话标识复用 Agent 和内存历史；首次访问时创建会话并初始化消息计数。 */
export function getConversation(request: AgentGenerateRequest["request"]): Conversation {
  let conversation = conversations.get(request.conversationId);
  if (conversation && conversation.photoId !== request.photoId)
    throw new Error("Conversation photo mismatch");
  if (!conversation) {
    conversation = {
      agent: createRawer(request),
      session: new MemorySession(),
      messageCount: 0,
      photoId: request.photoId,
    };
    conversations.set(request.conversationId, conversation);
  }
  return conversation;
}
