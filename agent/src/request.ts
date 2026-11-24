import { z } from "zod";
import { MAX_AGENT_ATTACHMENT_BYTES, type AgentSendRequest } from "../../shared/agent-protocol.ts";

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

export function parseAgentRequest(input: unknown): AgentSendRequest {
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
  return request;
}
