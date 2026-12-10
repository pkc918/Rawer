import { OpenAIProvider, Runner } from "@openai/agents";
import type { AgentConnection } from "@rawer/shared";
import { AnthropicProvider } from "./anthropicModel.ts";

/** 使用本次请求的凭据、地址和兼容协议创建 Runner，并禁用追踪。 */
export function createModelRunner(connection: AgentConnection, modelId: string): Runner {
  const modelProvider =
    connection.protocol === "anthropic"
      ? new AnthropicProvider({
          apiKey: connection.apiKey,
          baseURL: connection.baseURL,
        })
      : new OpenAIProvider({
          apiKey: connection.apiKey,
          baseURL: connection.baseURL,
          useResponses: connection.protocol === "openai-responses",
        });
  return new Runner({
    model: modelId,
    modelProvider,
    tracingDisabled: true,
    // Preserve call order when a model emits multiple edits for the same preview.
    toolExecution: { maxFunctionToolConcurrency: 1 },
  });
}
