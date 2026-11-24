import { OpenAIProvider, Runner } from "@openai/agents";
import type { AgentConnection } from "../../shared/agent-protocol.ts";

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
