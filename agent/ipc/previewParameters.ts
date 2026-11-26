import { z } from "zod";
import { isAgentPhotoSnapshot, type AgentPhotoSnapshot } from "@rawer/shared";
const id = z.string().min(1).max(1024);
const schema = z
  .object({
    type: z.literal("preview_result"),
    requestId: id,
    conversationId: id,
    photoId: id,
    previewId: id,
    snapshot: z.custom<AgentPhotoSnapshot>(isAgentPhotoSnapshot).optional(),
    error: z.literal("Preview unavailable").optional(),
  })
  .strict()
  .refine((v) => Boolean(v.snapshot) !== Boolean(v.error));
export function parsePreviewLine(line: string) {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return { handled: false as const };
  }
  if (!value || typeof value !== "object" || !("type" in value) || value.type !== "preview_result")
    return { handled: false as const };
  const parsed = schema.safeParse(value);
  return { handled: true as const, result: parsed.success ? parsed.data : null };
}
