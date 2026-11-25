import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import type { AgentResponse } from "@rawer/shared";
import { sendSchema } from "../schemas/index.ts";
import { streamReply } from "../runtime/reply.ts";

function respond(response: AgentResponse): void {
  process.stdout.write(`${JSON.stringify(response)}\n`);
}

async function handle(line: string): Promise<void> {
  let requestId: string | null = null;
  try {
    const command = sendSchema.parse(JSON.parse(line));
    requestId = command.requestId;
    const { conversationId } = command;
    const reply = await streamReply(command, (text) => {
      respond({ type: "delta", requestId: command.requestId, conversationId, text });
    });
    respond(reply);
  } catch {
    respond({ type: "error", requestId, message: "Agent 执行失败" });
  }
}

export function serveStdio(input: Readable): void {
  const lines = createInterface({ input });
  lines.on("line", (line) => {
    void handle(line);
  });
}
