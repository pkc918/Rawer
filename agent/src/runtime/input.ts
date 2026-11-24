import type { AgentInputItem } from "@openai/agents";
import type { AgentSendRequest } from "@shared/agent-protocol.ts";
import { AgentInputError } from "@agent/runtime/errors.ts";

export function createModelInput(request: AgentSendRequest): AgentInputItem[] {
  const content: Extract<AgentInputItem, { role: "user" }>["content"] = [
    { type: "input_text", text: request.prompt || "请根据附件内容回答。" },
  ];
  for (const attachment of request.attachments) {
    if (["image/png", "image/jpeg", "image/webp", "image/gif"].includes(attachment.mimeType)) {
      content.push({
        type: "input_image",
        image: `data:${attachment.mimeType};base64,${attachment.dataBase64}`,
      });
    } else if (
      attachment.mimeType.startsWith("text/") ||
      /\.(txt|md|csv|json|xml|yaml|yml)$/i.test(attachment.name)
    ) {
      const bytes = Buffer.from(attachment.dataBase64, "base64");
      if (bytes.length > 200_000) throw new AgentInputError("文本附件过大，请缩小后重试");
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new AgentInputError("文本附件需使用 UTF-8 编码");
      }
      content.push({
        type: "input_text",
        text: `用户提供的附件 ${JSON.stringify(attachment.name)}：\n${text}`,
      });
    } else {
      throw new AgentInputError("当前支持图片和 UTF-8 文本附件，请转换其他文件后再发送");
    }
  }
  return [{ role: "user", content }];
}
