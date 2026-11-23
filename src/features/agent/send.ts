import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  MAX_AGENT_ATTACHMENT_BYTES,
  type AgentModelSelection,
  type AgentReply,
  type AgentSendRequest,
} from "../../../shared/agent-protocol";

export type { AgentModelSelection };
export type AgentDraftAttachment = { id: string; file: File };
const deliveries = new Map<string, Promise<void>>();

export async function prepareAgentRequest(input: {
  requestId: string;
  conversationId: string;
  photoId: string;
  prompt: string;
  model: AgentModelSelection | null;
  teachingMode: boolean;
  attachments: AgentDraftAttachment[];
}): Promise<AgentSendRequest> {
  // Capture all controls and File references synchronously, before reading attachment bytes.
  const files = [...input.attachments];
  const snapshot = { ...input, model: input.model ? { ...input.model } : null };
  if (
    files.reduce((bytes, attachment) => bytes + attachment.file.size, 0) >
    MAX_AGENT_ATTACHMENT_BYTES
  ) {
    throw new Error("附件总大小不能超过 32 MB");
  }
  const attachments = await Promise.all(
    files.map(async ({ id, file }) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      return {
        id,
        name: file.name,
        mimeType: file.type,
        byteLength: file.size,
        dataBase64: btoa(binary),
      };
    }),
  );
  return { ...snapshot, type: "send", attachments };
}

export async function publishToAgent(request: AgentSendRequest): Promise<AgentReply> {
  if (!isTauri()) throw new Error("请在 Rawer 桌面端发送到 Agent");
  const reply = await invoke<AgentReply>("send_to_agent", { request });
  if (
    !reply ||
    reply.type !== "completed" ||
    reply.requestId !== request.requestId ||
    reply.conversationId !== request.conversationId ||
    !Number.isSafeInteger(reply.messageCount) ||
    reply.messageCount < 1 ||
    typeof reply.text !== "string" ||
    !reply.text.trim() ||
    !reply.model ||
    ![reply.model.providerId, reply.model.accountId, reply.model.modelId].every(
      (id) => typeof id === "string" && id.trim().length > 0,
    )
  ) {
    throw new Error("Agent 返回了无效的回答");
  }
  return reply;
}

export function sendAgentMessage(
  input: Parameters<typeof prepareAgentRequest>[0],
): Promise<AgentReply> {
  const conversationId = input.conversationId;
  const prepared = prepareAgentRequest(input);
  // Attachment preparation may fail before an earlier send has finished.
  void prepared.catch(() => {});
  const result = (deliveries.get(conversationId) ?? Promise.resolve()).then(async () =>
    publishToAgent(await prepared),
  );
  const tail = result.then(
    () => {},
    () => {},
  );
  deliveries.set(conversationId, tail);
  void tail.then(() => {
    if (deliveries.get(conversationId) === tail) deliveries.delete(conversationId);
  });
  return result;
}
