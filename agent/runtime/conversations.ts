import { MemorySession } from "@openai/agents";
import type { AgentSendRequest } from "@rawer/shared";
import { createRawer } from "../agents/rawer.ts";

type Conversation = {
  agent: ReturnType<typeof createRawer>;
  session: MemorySession;
  messageCount: number;
};

const conversations = new Map<string, Conversation>();

export function getConversation(request: AgentSendRequest): Conversation {
  let conversation = conversations.get(request.conversationId);
  if (!conversation) {
    conversation = { agent: createRawer(request), session: new MemorySession(), messageCount: 0 };
    conversations.set(request.conversationId, conversation);
  }
  return conversation;
}
