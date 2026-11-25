import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import {sendSchema} from "../schemas/index.ts";
import {z} from "zod";
import type {AgentReceipt} from "@rawer/shared";

export async function serveStdio(input: Readable): Promise<void> {
  const lines = createInterface({ input });
  const messageCounts = new Map<string, number>();

  lines.on('line', (input: string) => {
    if (!input.trim()) return;

    try {
      const raw = JSON.parse(input)
      const request = sendSchema.parse(raw)

      const messageCount = (messageCounts.get(request.conversationId) ?? 0) + 1;
      messageCounts.set(request.conversationId, messageCount)

      const receipt: AgentReceipt = {
        type: "received",
        requestId: request.requestId,
        conversationId: request.conversationId,
        messageCount,
        modelCalls: 0,
      }

      // 发给 Rust
      process.stdout.write(`${JSON.stringify(receipt)}\n`);
    } catch (e) {
      if (e instanceof z.ZodError){
        console.error(e)
      } else {
        console.error('json不合法')
      }
    }
  })
}