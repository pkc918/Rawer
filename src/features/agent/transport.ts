import { invoke, isTauri } from "@tauri-apps/api/core";
import type { AgentDelivery, AgentSendRequest } from "../../../shared/agent-protocol";
import { parseAgentReply } from "./response";

export async function publishToAgent(request: AgentSendRequest): Promise<AgentDelivery> {
  if (!isTauri()) throw new Error("请在 Rawer 桌面端发送到 Agent");
  const reply = await invoke<unknown>("send_to_agent", { request });
  return parseAgentReply(reply, request);
}
