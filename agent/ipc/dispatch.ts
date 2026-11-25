import type { AgentResponse } from "@rawer/shared";
import { streamReply } from "../runtime/streamReply.ts";
import { parseRequest } from "./parseRequest.ts";

export async function dispatchLine(
  line: string,
  respond: (response: AgentResponse) => void,
): Promise<void> {
  const { command, requestId } = parseRequest(line);
  if (!command) {
    respond({ type: "error", requestId, message: "Agent 执行失败" });
    return;
  }
  const { request, connection } = command;
  try {
    const reply = await streamReply(request, connection, (text) => {
      respond({ type: "delta", requestId, conversationId: request.conversationId, text });
    });
    respond(reply);
  } catch {
    respond({ type: "error", requestId, message: "Agent 执行失败" });
  }
}
