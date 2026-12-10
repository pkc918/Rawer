import { appLocales, MAX_AGENT_ATTACHMENT_BYTES } from "@rawer/shared";
import { isAgentPhotoSnapshot, type AgentPhotoSnapshot } from "@rawer/shared";
import { z } from "zod";

const id = z.string().trim().min(1).max(1024);
const attachment = z
  .object({
    id,
    name: id,
    mimeType: z.string().max(256),
    byteLength: z.number().int().min(0).max(MAX_AGENT_ATTACHMENT_BYTES),
    dataBase64: z.string().max(Math.ceil(MAX_AGENT_ATTACHMENT_BYTES / 3) * 4),
  })
  .strict();

export const sendSchema = z
  .object({
    type: z.literal("send"),
    requestId: id,
    conversationId: id,
    photoId: id,
    prompt: z.string().max(100_000),
    model: z.object({ providerId: id, accountId: id, modelId: id }).strict().nullable(),
    teachingMode: z.boolean(),
    locale: z.enum(appLocales).optional(),
    attachments: z.array(attachment).max(100),
    photo: z.custom<AgentPhotoSnapshot>(isAgentPhotoSnapshot).optional(),
  })
  .strict();

export const generateSchema = z
  .object({
    type: z.literal("generate"),
    request: sendSchema.extend({ model: sendSchema.shape.model.unwrap() }),
    connection: z
      .object({
        apiKey: id,
        baseURL: z.url(),
        protocol: z.enum(["openai-chat", "openai-responses", "anthropic", "gemini"]).optional(),
      })
      .strict(),
  })
  .strict();
