import type { AgentReply } from "@rawer/shared";
import { prepareAgentRequest } from "./request";
import { publishToAgent } from "./transport";

const deliveries = new Map<string, Promise<void>>();

export function sendAgentMessage(
  input: Parameters<typeof prepareAgentRequest>[0],
  onChunk?: (text: string) => void,
): Promise<AgentReply> {
  const conversationId = input.conversationId;
  const prepared = prepareAgentRequest(input);
  // Attachment preparation may fail before an earlier send has finished.
  void prepared.catch(() => {});
  const result = (deliveries.get(conversationId) ?? Promise.resolve()).then(async () =>
    publishToAgent(await prepared, onChunk),
  );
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
