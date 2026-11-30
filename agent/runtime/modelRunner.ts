import { OpenAIProvider, Runner } from "@openai/agents";
import type { AgentConnection } from "@rawer/shared";

/** 使用本次请求的凭据和地址创建 Chat Completions Runner，并禁用追踪。 */
export function createModelRunner(connection: AgentConnection, modelId: string): Runner {
  return new Runner({
    model: modelId,
    modelProvider: new OpenAIProvider({
      apiKey: connection.apiKey,
      baseURL: connection.baseURL,
      useResponses: false,
    }),
    tracingDisabled: true,
    // Preserve call order when a model emits multiple edits for the same preview.
    toolExecution: { maxFunctionToolConcurrency: 1 },
  });
}
