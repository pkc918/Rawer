import type { AgentInputItem } from "@openai/agents";
import type { AgentSendRequest } from "@rawer/shared";

/** 将本轮文本和附件转换为模型输入：图片使用数据 URL，其他附件按 UTF-8 文本读取。 */
export function modelInput(request: AgentSendRequest): AgentInputItem[] {
  return [
    {
      role: "user",
      content: [
        { type: "input_text", text: request.prompt },
        // 根据附件 MIME 类型构造图片或文本内容项。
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
