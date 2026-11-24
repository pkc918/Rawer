import { MemorySession, type Agent, type Runner } from "@openai/agents";
import { createRawer, updateRawer } from "@agent/agents/rawer.ts";
import {
  type AgentReceipt,
  type AgentSendRequest,
  type AgentReply,
} from "@shared/agent-protocol.ts";
import { AgentInputError } from "@agent/runtime/errors.ts";
import { createModelInput } from "@agent/runtime/input.ts";

type ConversationState = {
  agent: Agent;
  requests: AgentSendRequest[];
  session: MemorySession;
  tail: Promise<void>;
  running: boolean;
};

/** Conversation state and execution; callers validate transport parameters before admission. */
export class AgentConversations {
  private readonly conversations = new Map<string, ConversationState>();
  private readonly receipts = new Map<string, { fingerprint: string; receipt: AgentReceipt }>();
  private readonly answers = new Map<string, Promise<AgentReply>>();

  receive(input: AgentSendRequest): AgentReceipt {
    return this.admit(input, true);
  }

  private admit(input: AgentSendRequest, configure: boolean): AgentReceipt {
    const request = structuredClone(input);
    const fingerprint = JSON.stringify(request);
    const previous = this.receipts.get(request.requestId);
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new Error("请求 ID 已用于其他内容");
      return { ...previous.receipt };
    }
    let conversation = this.conversations.get(request.conversationId);
    if (!conversation) {
      const agent = createRawer(request);
      conversation = {
        agent,
        requests: [],
        session: new MemorySession({ sessionId: request.conversationId }),
        tail: Promise.resolve(),
        running: false,
      };
      this.conversations.set(request.conversationId, conversation);
    } else if (configure && !conversation.running) {
      updateRawer(conversation.agent, request);
    }
    // Queue each complete request. Later UI changes cannot mutate a previously received turn.
    conversation.requests.push(request);
    const receipt: AgentReceipt = {
      type: "received",
      requestId: request.requestId,
      conversationId: request.conversationId,
      messageCount: conversation.requests.length,
      modelCalls: 0,
    };
    this.receipts.set(request.requestId, { fingerprint, receipt });
    return { ...receipt };
  }

  answer(input: AgentSendRequest, runner: Runner): Promise<AgentReply> {
    const receipt = this.admit(input, false);
    const existing = this.answers.get(receipt.requestId);
    if (existing) return existing;
    const conversation = this.conversations.get(receipt.conversationId)!;
    const request = conversation.requests.find(
      (request) => request.requestId === receipt.requestId,
    )!;
    const answer = conversation.tail.then(async () => {
      if (!request.model) throw new AgentInputError("请先选择可用模型");
      const modelInput = createModelInput(request);
      const previous = structuredClone(await conversation.session.getItems());
      conversation.running = true;
      updateRawer(conversation.agent, request);
      try {
        const result = await runner.run(conversation.agent, modelInput, {
          session: conversation.session,
          maxTurns: 4,
          signal: AbortSignal.timeout(120_000),
        });
        if (!result.finalOutput?.trim()) throw new AgentInputError("模型未返回回答，请稍后重试");
        return {
          type: "completed" as const,
          requestId: request.requestId,
          conversationId: request.conversationId,
          messageCount: receipt.messageCount,
          text: result.finalOutput,
          model: { ...request.model },
        };
      } catch (error) {
        // Failed turns must not leave a half-finished user/tool exchange in future context.
        await conversation.session.clearSession();
        await conversation.session.addItems(previous);
        throw error;
      } finally {
        conversation.running = false;
      }
    });
    conversation.tail = answer.then(
      () => {},
      () => {},
    );
    this.answers.set(receipt.requestId, answer);
    return answer;
  }

  getAgent(conversationId: string): Agent | undefined {
    return this.conversations.get(conversationId)?.agent;
  }

  getRequests(conversationId: string): AgentSendRequest[] {
    return structuredClone(this.conversations.get(conversationId)?.requests ?? []);
  }
}
