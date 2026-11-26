import type { AgentReply } from "@rawer/shared";
import { prepareAgentRequest } from "./request";
import { publishToAgent } from "./transport";
import { createAgentPhotoSession, type AgentPhotoOptions } from "./photoSession";

const deliveries = new Map<string, Promise<void>>();

export function sendAgentMessage(
  input: Parameters<typeof prepareAgentRequest>[0],
  onChunk?: (text: string) => void,
  options?: AgentPhotoOptions,
): Promise<AgentReply> {
  const conversationId = input.conversationId;
  let photo: ReturnType<typeof createAgentPhotoSession> | undefined;
  try {
    photo = options ? createAgentPhotoSession(input.requestId, options) : undefined;
  } catch (error) {
    return Promise.reject(error);
  }
  const prepared = prepareAgentRequest(input);
  // Attachment preparation may fail before an earlier send has finished.
  void prepared.catch(() => {});
  const result = (deliveries.get(conversationId) ?? Promise.resolve()).then(async () => {
    try {
      const request = await prepared;
      if (photo) request.photo = await photo.initial();
      const reply = await publishToAgent(request, onChunk, photo?.preview);
      photo?.commit(reply);
      return reply;
    } finally {
      photo?.dispose();
    }
  });
  const tail = result.then(
    () => {},
    () => {},
  );
  deliveries.set(conversationId, tail);
  void tail.then(() => {
    if (deliveries.get(conversationId) === tail) deliveries.delete(conversationId);
  });
  return result;
}
