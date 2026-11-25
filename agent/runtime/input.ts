import type { AgentInputItem } from "@openai/agents";
import type { AgentSendRequest } from "@rawer/shared";

export function modelInput(request: AgentSendRequest): AgentInputItem[] {
  return [
    {
      role: "user",
      content: [
        { type: "input_text", text: request.prompt },
        ...request.attachments.map((file) =>
          file.mimeType.startsWith("image/")
            ? {
                type: "input_image" as const,
                image: `data:${file.mimeType};base64,${file.dataBase64}`,
              }
            : {
                type: "input_text" as const,
                text: `附件 ${file.name}:\n${Buffer.from(file.dataBase64, "base64").toString("utf8")}`,
              },
        ),
      ],
    },
  ];
}
