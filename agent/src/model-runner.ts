import { OpenAIProvider, Runner, type AgentInputItem } from "@openai/agents";
import type { AgentConnection, AgentSendRequest } from "../../shared/agent-protocol.ts";

export function createModelRunner(connection: AgentConnection): Runner {
  return new Runner({
    modelProvider: new OpenAIProvider({
      apiKey: connection.apiKey,
      baseURL: connection.baseURL,
      useResponses: false,
    }),
    tracingDisabled: true,
  });
}

export class AgentInputError extends Error {}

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

export function modelErrorMessage(error: unknown): string {
  if (error instanceof AgentInputError) return error.message;
  const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
  if (status === 401 || status === 403) return "模型认证失败，请检查供应商 API Key 和访问权限";
  if (status === 429) return "供应商限流或额度不足，请稍后重试";
  if (status === 400 || status === 404) return "模型不支持当前请求，请检查所选模型与附件类型";
  if (error instanceof Error && /timeout|abort/i.test(error.name)) return "回答超时，请稍后重试";
  return "生成回答失败，请检查供应商配置和网络后重试";
}
