import type { AgentResponse, AgentSendRequest } from "@shared/agent-protocol.ts";
import { AgentConversations } from "@agent/runtime/conversations.ts";
import { AgentProtocolError, parseAgentCommand } from "@agent/ipc/protocol.ts";
import { logAgentRequest } from "@agent/ipc/logger.ts";

/** Receive-only until model calls are explicitly re-enabled. Never construct a Runner here. */
export function createAgentHandler(
  inbox = new AgentConversations(),
  logRequest: (request: AgentSendRequest) => void = logAgentRequest,
) {
  return async (line: string): Promise<AgentResponse> => {
    let requestId: string | null = null;
    try {
      const command = parseAgentCommand(line);
      // Older native processes may still send a generate envelope. Ignore its connection.
      const request = command.type === "generate" ? command.request : command;
      requestId = request.requestId;
      const receipt = inbox.receive(request);
      logRequest(request);
      return receipt;
    } catch (error) {
      return {
        type: "error",
        requestId: error instanceof AgentProtocolError ? error.requestId : requestId,
        message:
          error instanceof AgentProtocolError
            ? error.message
            : "Agent 未能接收请求，请检查消息和附件格式",
      };
    }
  };
}
