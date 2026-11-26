import {
  isAgentParameterChanges,
  isAgentPhotoSnapshot,
  type AgentPhotoSnapshot,
  type AgentPreviewRequest,
  type AgentPreviewResult,
  type AgentSendRequest,
} from "@rawer/shared";

export function parsePreviewRequest(
  value: unknown,
  request: AgentSendRequest,
): AgentPreviewRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (
    v.type !== "preview" ||
    v.requestId !== request.requestId ||
    v.conversationId !== request.conversationId ||
    v.photoId !== request.photoId ||
    typeof v.previewId !== "string" ||
    !v.previewId ||
    v.previewId.length > 1024
  )
    return null;
  if (
    !isAgentParameterChanges(v.changes) ||
    Object.keys(v).sort().join() !== "changes,conversationId,photoId,previewId,requestId,type"
  )
    return null;
  return v as AgentPreviewRequest;
}
export function encodePreviewResult(
  event: AgentPreviewRequest,
  snapshot?: AgentPhotoSnapshot,
): AgentPreviewResult {
  const fields = {
    type: "preview_result" as const,
    requestId: event.requestId,
    conversationId: event.conversationId,
    photoId: event.photoId,
    previewId: event.previewId,
  };
  if (!snapshot) return { ...fields, error: "Preview unavailable" };
  if (!isAgentPhotoSnapshot(snapshot)) throw new Error("无效的 Agent 预览");
  return { ...fields, snapshot };
}
