import { describe, expect, it, vi } from "vite-plus/test";
import { AgentConversations } from "@agent/runtime/conversations.ts";
import { createAgentHandler } from "@agent/ipc/handler.ts";
import { parseAgentCommand } from "@agent/ipc/protocol.ts";
import { parseAgentRequest } from "@agent/ipc/request.ts";
import type { AgentSendRequest } from "@shared/agent-protocol.ts";

function request(): AgentSendRequest {
  return {
    type: "send",
    requestId: "request-1",
    conversationId: "conversation-1",
    photoId: "photo-1",
    prompt: "保留原始参数",
    model: { providerId: "deepseek", accountId: "account-1", modelId: "model-a" },
    teachingMode: true,
    attachments: [],
  };
}

const attachment = {
  id: "attachment-1",
  name: "reference.txt",
  mimeType: "text/plain",
  byteLength: 5,
  dataBase64: "aGVsbG8=",
};

describe("Agent parameter boundary", () => {
  it("decodes attachments and snapshots parameters independently of conversation state", () => {
    const input = { ...request(), prompt: "", attachments: [{ ...attachment }] };
    const parsed = parseAgentRequest(input);
    input.model!.modelId = "changed";
    input.attachments[0].dataBase64 = "changed";
    expect(parsed.model?.modelId).toBe("model-a");
    expect(Buffer.from(parsed.attachments[0].dataBase64, "base64").toString()).toBe("hello");
  });

  it.each([
    { prompt: " " },
    { attachments: [{ ...attachment, byteLength: 99 }] },
    { attachments: [{ ...attachment, dataBase64: "aGVsbG8" }] },
    { teachingMode: "true" },
    { generateAnswer: true },
    { apiKey: "private-key" },
  ])("rejects invalid parameters before touching the inbox or logging: %j", async (patch) => {
    const inbox = new AgentConversations();
    const logRequest = vi.fn();
    const handle = createAgentHandler(inbox, logRequest);
    const response = await handle(
      JSON.stringify({
        type: "generate",
        request: { ...request(), ...patch },
        connection: { apiKey: "private-key", baseURL: "https://example.com/v1" },
      }),
    );
    expect(response).toMatchObject({ type: "error", requestId: "request-1" });
    expect(JSON.stringify(response)).not.toContain("private-key");
    expect(inbox.getRequests("conversation-1")).toEqual([]);
    expect(inbox.getAgent("conversation-1")).toBeUndefined();
    expect(logRequest).not.toHaveBeenCalled();
  });

  it("keeps native credentials separate from the conversation parameters", () => {
    const input = request();
    const command = parseAgentCommand(
      JSON.stringify({
        type: "generate",
        request: input,
        connection: { apiKey: "private-key", baseURL: "https://example.com/v1" },
      }),
    );
    expect(command.type).toBe("generate");
    if (command.type !== "generate") throw new Error("Expected a generate command");
    expect(command.request).toEqual(input);
    expect(JSON.stringify(command.request)).not.toContain("private-key");
  });

  it("correlates invalid connection errors without leaking credentials or admitting messages", async () => {
    const inbox = new AgentConversations();
    const logRequest = vi.fn();
    const handle = createAgentHandler(inbox, logRequest);
    expect(
      await handle(
        JSON.stringify({
          type: "generate",
          request: request(),
          connection: { apiKey: "private-key", baseURL: "invalid-private-url" },
        }),
      ),
    ).toEqual({
      type: "error",
      requestId: "request-1",
      message: "Agent 未能接收请求，请检查消息和附件格式",
    });
    expect(inbox.getRequests("conversation-1")).toEqual([]);
    expect(logRequest).not.toHaveBeenCalled();
  });
});
