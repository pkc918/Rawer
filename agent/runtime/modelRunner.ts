import { OpenAIProvider, Runner } from "@openai/agents";
import type { AgentConnection } from "@rawer/shared";

/** 使用本次请求的凭据和地址创建 Chat Completions Runner，并禁用追踪。 */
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
