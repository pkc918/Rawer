import { MAX_AGENT_ATTACHMENT_BYTES} from "@rawer/shared";
import z from "zod";

export const sendSchema = z
    .object({
        type: z.literal("send"),
        requestId: z.uuid(),
        conversationId: z.uuid(),
        photoId: z.uuid(),
        prompt: z.string().max(100_000),
        model: z.object({ providerId: z.uuid(), accountId: z.uuid(), modelId: z.uuid() }).strict().nullable(),
        teachingMode: z.boolean(),
        attachments: z
            .array(
                z
                    .object({
                        id: z.uuid(),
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