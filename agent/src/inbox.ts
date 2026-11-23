import { z } from "zod";
import { MemorySession, type Agent, type Runner } from "@openai/agents";
import { createTextAgent, updateTextAgent } from "./agents.ts";
import {
  MAX_AGENT_ATTACHMENT_BYTES,
  type AgentReceipt,
  type AgentSendRequest,
  type AgentReply,
} from "../../shared/agent-protocol.ts";
import { AgentInputError, createModelInput } from "./model-runner.ts";

const id = z.string().trim().min(1).max(512);
const requestSchema = z
  .object({
    type: z.literal("send"),
    requestId: id,
    conversationId: id,
    photoId: id,
    prompt: z.string().max(100_000),
    model: z.object({ providerId: id, accountId: id, modelId: id }).strict().nullable(),
    teachingMode: z.boolean(),
    attachments: z
      .array(
        z
          .object({
            id,
            name: z.string().min(1).max(1024),
            mimeType: z.string().max(256),
            byteLength: z.number().int().min(0).max(MAX_AGENT_ATTACHMENT_BYTES),
            dataBase64: z.string().max(Math.ceil(MAX_AGENT_ATTACHMENT_BYTES / 3) * 4),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();

type InboxConversation = {
  agent: Agent;
  requests: AgentSendRequest[];
  session: MemorySession;
  tail: Promise<void>;
  running: boolean;
};

/** Receive-only: one Agent per conversation, immutable request snapshots, no Runner/provider. */
export class AgentInbox {
  private readonly conversations = new Map<string, InboxConversation>();
  private readonly receipts = new Map<string, { fingerprint: string; receipt: AgentReceipt }>();
  private readonly answers = new Map<string, Promise<AgentReply>>();

  receive(input: unknown): AgentReceipt {
    return this.admit(input, true);
  }

  private admit(input: unknown, configure: boolean): AgentReceipt {
    const request = requestSchema.parse(input);
    if (!request.prompt.trim() && !request.attachments.length) throw new Error("消息不能为空");
    let bytes = 0;
    for (const attachment of request.attachments) {
      bytes += attachment.byteLength;
      if (bytes > MAX_AGENT_ATTACHMENT_BYTES) throw new Error("附件总大小不能超过 32 MB");
      const decoded = Buffer.from(attachment.dataBase64, "base64");
      if (
        decoded.byteLength !== attachment.byteLength ||
        decoded.toString("base64") !== attachment.dataBase64
      ) {
        throw new Error("附件内容无效");
      }
    }
    const fingerprint = JSON.stringify(request);
    const previous = this.receipts.get(request.requestId);
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new Error("请求 ID 已用于其他内容");
      return { ...previous.receipt };
    }
    let conversation = this.conversations.get(request.conversationId);
    if (!conversation) {
      const agent = createTextAgent(request);
      conversation = {
        agent,
        requests: [],
        session: new MemorySession({ sessionId: request.conversationId }),
        tail: Promise.resolve(),
        running: false,
      };
      this.conversations.set(request.conversationId, conversation);
    } else if (configure && !conversation.running) {
      updateTextAgent(conversation.agent, request);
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

  answer(input: unknown, runner: Runner): Promise<AgentReply> {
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
      updateTextAgent(conversation.agent, request);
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
