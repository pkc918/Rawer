import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import type { AgentResponse } from "@shared/agent-protocol.ts";
import { createAgentHandler } from "@agent/ipc/handler.ts";

export async function serveStdio(
  input: Readable,
  respond: (response: AgentResponse) => void,
  handle: (line: string) => Promise<AgentResponse> = createAgentHandler(),
): Promise<void> {
  const lines = createInterface({ input, crlfDelay: Infinity });
  const pending = new Set<Promise<void>>();
  for await (const line of lines) {
    if (!line.trim()) continue;
    const work = handle(line).then(respond);
    pending.add(work);
    void work.then(
      () => pending.delete(work),
      () => {},
    );
  }
  await Promise.all(pending);
}
