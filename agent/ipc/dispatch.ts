import type { AgentResponse } from "@rawer/shared";
import { streamReply } from "../runtime/streamReply.ts";
import { parseRequest } from "./parseRequest.ts";
import { createPreviewInbox, receivePreviewLine } from "./previewInbox.ts";

/** 将合法请求交给运行时，返回关联的文本增量和最终结果，失败时返回统一错误。 */
export async function dispatchLine(
  line: string,
  respond: (response: AgentResponse) => void,
): Promise<void> {
  if (receivePreviewLine(line)) return;
  const { command, requestId } = parseRequest(line);
  if (!command) {
    respond({ type: "error", requestId, message: "Invalid agent request" });
    return;
  }
  const { request, connection } = command;
  const inbox = createPreviewInbox(request, respond);
  try {
    // 将每个文本片段封装为带请求和会话标识的 IPC 增量响应。
    const reply = await streamReply(
      request,
      connection,
      (text) => {
        respond({ type: "delta", requestId, conversationId: request.conversationId, text });
      },
      inbox.preview,
    );
    respond(reply);
  } catch {
    respond({ type: "error", requestId, message: "Agent execution failed" });
  } finally {
    inbox.dispose();
  }
}
