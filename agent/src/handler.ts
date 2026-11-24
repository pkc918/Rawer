import type { Runner } from "@openai/agents";
import type { AgentConnection, AgentResponse } from "../../shared/agent-protocol.ts";
import { modelErrorMessage } from "./errors.ts";
import { AgentInbox } from "./inbox.ts";
import { createModelRunner } from "./model-runner.ts";
import { AgentProtocolError, parseAgentCommand } from "./protocol.ts";

/** Connect the protocol boundary to conversation execution without owning stream I/O. */
export function createAgentHandler(
  inbox = new AgentInbox(),
  runnerFactory: (connection: AgentConnection) => Runner = createModelRunner,
) {
  return async (line: string): Promise<AgentResponse> => {
    let requestId: string | null = null;
    let generating = false;
    try {
      const command = parseAgentCommand(line);
      if (command.type === "generate") {
        requestId = command.request.requestId;
        generating = true;
        return await inbox.answer(command.request, runnerFactory(command.connection));
      }
      requestId = command.requestId;
      return inbox.receive(command);
    } catch (error) {
      return {
        type: "error",
        requestId: error instanceof AgentProtocolError ? error.requestId : requestId,
        message:
          error instanceof AgentProtocolError
            ? error.message
            : generating
              ? modelErrorMessage(error)
              : "Agent 未能接收请求，请检查消息和附件格式",
      };
    }
  };
}
