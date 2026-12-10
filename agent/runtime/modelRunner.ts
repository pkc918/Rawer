import { OpenAIProvider, Runner, type ModelProvider } from "@openai/agents";
import type { AgentConnection } from "@rawer/shared";
import { AnthropicProvider } from "./anthropicModel.ts";
import { GeminiProvider } from "./geminiModel.ts";

/** 使用本次请求的凭据、地址和兼容协议创建 Runner，并禁用追踪。 */
export function createModelRunner(connection: AgentConnection, modelId: string): Runner {
  let modelProvider: ModelProvider;
  if (connection.protocol === "anthropic") {
    modelProvider = new AnthropicProvider({
      apiKey: connection.apiKey,
      baseURL: connection.baseURL,
    });
  } else if (connection.protocol === "gemini") {
    modelProvider = new GeminiProvider({
      apiKey: connection.apiKey,
      baseURL: connection.baseURL,
    });
  } else {
    modelProvider = new OpenAIProvider({
      apiKey: connection.apiKey,
      baseURL: connection.baseURL,
      useResponses: connection.protocol === "openai-responses",
    });
  }
  return new Runner({
    model: modelId,
    modelProvider,
    tracingDisabled: true,
    // Preserve call order when a model emits multiple edits for the same preview.
    toolExecution: { maxFunctionToolConcurrency: 1 },
  });
}
