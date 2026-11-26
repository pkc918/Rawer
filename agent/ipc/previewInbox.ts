import { randomUUID } from "node:crypto";
import type {
  AgentPhotoSnapshot,
  AgentPreviewRequest,
  AgentParameterChanges,
  AgentSendRequest,
} from "@rawer/shared";
import { parsePreviewLine } from "./previewParameters.ts";
type Waiting = {
  request: AgentPreviewRequest;
  resolve: (snapshot: AgentPhotoSnapshot) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};
const waiting = new Map<string, Waiting>();

/** Consume replies independently so the process input loop never waits for rendering. */
export function receivePreviewLine(line: string): boolean {
  const parsed = parsePreviewLine(line);
  if (!parsed.handled) return false;
  const result = parsed.result;
  if (!result) return true;
  const entry = waiting.get(result.previewId);
  if (
    !entry ||
    result.requestId !== entry.request.requestId ||
    result.conversationId !== entry.request.conversationId ||
    result.photoId !== entry.request.photoId
  )
    return true;
  waiting.delete(result.previewId);
  clearTimeout(entry.timer);
  if (result.snapshot) entry.resolve(result.snapshot);
  else entry.reject(new Error("Preview unavailable"));
  return true;
}

export function createPreviewInbox(
  request: AgentSendRequest,
  respond: (event: AgentPreviewRequest) => void,
) {
  return {
    preview(changes: AgentParameterChanges): Promise<AgentPhotoSnapshot> {
      const event: AgentPreviewRequest = {
        type: "preview",
        requestId: request.requestId,
        conversationId: request.conversationId,
        photoId: request.photoId,
        previewId: randomUUID(),
        changes: structuredClone(changes),
      };
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.delete(event.previewId);
          reject(new Error("Preview timed out"));
        }, 30_000);
        waiting.set(event.previewId, { request: event, resolve, reject, timer });
        try {
          respond(event);
        } catch {
          clearTimeout(timer);
          waiting.delete(event.previewId);
          reject(new Error("Preview unavailable"));
        }
      });
    },
    dispose() {
      for (const [id, entry] of waiting)
        if (entry.request.requestId === request.requestId) {
          clearTimeout(entry.timer);
          waiting.delete(id);
          entry.reject(new Error("Preview cancelled"));
        }
    },
  };
}
