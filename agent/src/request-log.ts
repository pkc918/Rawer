import type { AgentSendRequest } from "../../shared/agent-protocol.ts";

/** stderr is diagnostic output; stdout is reserved for the JSON-lines protocol. */
export function logAgentRequest(request: AgentSendRequest): void {
  console.error("[agent:received]", JSON.stringify(request));
}
