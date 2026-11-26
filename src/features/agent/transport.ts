import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import {
  MAX_AGENT_PREVIEW_ROUNDS,
  type AgentPhotoSnapshot,
  type AgentParameterChanges,
  type AgentReply,
  type AgentSendRequest,
  type AgentPreviewResult,
} from "@rawer/shared";
import { parsePreviewRequest, encodePreviewResult } from "./previewProtocol";
import { parseAgentDelta, parseAgentReply } from "./response";

export async function publishToAgent(
  request: AgentSendRequest,
  onChunk?: (text: string) => void,
  preview?: (changes: AgentParameterChanges) => Promise<AgentPhotoSnapshot>,
): Promise<AgentReply> {
  if (!isTauri()) throw new Error("请在 Rawer 桌面端发送到 Agent");
  const onEvent = new Channel<unknown>();
  const seen = new Set<string>();
  let pending: Promise<void> = Promise.resolve();
  let previewError: unknown;
  onEvent.onmessage = (value) => {
    const text = parseAgentDelta(value, request);
    if (text !== null) onChunk?.(text);
    const event = parsePreviewRequest(value, request);
    if (!event || seen.has(event.previewId)) return;
    seen.add(event.previewId);
    pending = pending
      .then(async () => {
        let response: AgentPreviewResult;
        try {
          if (!preview || seen.size > MAX_AGENT_PREVIEW_ROUNDS)
            throw new Error("无效的 Agent 预览请求");
          const snapshot = await preview(event.changes);
          response = encodePreviewResult(event, snapshot);
        } catch (error) {
          previewError = error;
          response = encodePreviewResult(event);
        }
        await invoke("submit_agent_preview", { response });
      })
      .catch((error) => {
        previewError = error;
      });
  };
  try {
    const reply = await invoke<unknown>("send_to_agent", { request, onEvent });
    await pending;
    if (previewError) throw previewError;
    return parseAgentReply(reply, request);
  } catch (error) {
    await pending;
    throw previewError ?? error;
  }
}
