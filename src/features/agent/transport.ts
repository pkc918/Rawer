import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type { AgentReply, AgentSendRequest } from "@rawer/shared";
import { parseAgentDelta, parseAgentReply } from "./response";

export async function publishToAgent(
  request: AgentSendRequest,
  onChunk?: (text: string) => void,
): Promise<AgentReply> {
  if (!isTauri()) throw new Error("请在 Rawer 桌面端发送到 Agent");
  const onEvent = new Channel<unknown>();
  onEvent.onmessage = (value) => {
    const text = parseAgentDelta(value, request);
    if (text !== null) onChunk?.(text);
  };
  const reply = await invoke<unknown>("send_to_agent", { request, onEvent });
  return parseAgentReply(reply, request);
}
