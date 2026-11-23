import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import type { AgentReceipt } from "../../shared/agent-protocol.ts";
import type { AgentConnection, AgentReply } from "../../shared/agent-protocol.ts";
import { z } from "zod";
import type { Runner } from "@openai/agents";
import { createModelRunner, modelErrorMessage } from "./model-runner.ts";
import { AgentInbox } from "./inbox.ts";

type AgentError = { type: "error"; requestId: string | null; message: string };
const generationSchema = z
  .object({
    type: z.literal("generate"),
    request: z.unknown(),
    connection: z
      .object({
        apiKey: z.string().min(1),
        baseURL: z.url().refine((url) => url.startsWith("https://")),
      })
      .strict(),
  })
  .strict();

export async function serveStdio(
  input: Readable,
  respond: (response: AgentReceipt | AgentReply | AgentError) => void,
  inbox = new AgentInbox(),
  runnerFactory: (connection: AgentConnection) => Runner = createModelRunner,
): Promise<void> {
  const lines = createInterface({ input, crlfDelay: Infinity });
  const pending = new Set<Promise<void>>();
  async function dispatch(line: string): Promise<void> {
    if (!line.trim()) return;
    let requestId: string | null = null;
    let generating = false;
    try {
      const raw: unknown = JSON.parse(line);
      if (raw && typeof raw === "object" && "requestId" in raw && typeof raw.requestId === "string")
        requestId = raw.requestId;
      if (raw && typeof raw === "object" && "type" in raw && raw.type === "generate") {
        if (
          "request" in raw &&
          raw.request &&
          typeof raw.request === "object" &&
          "requestId" in raw.request &&
          typeof raw.request.requestId === "string"
        )
          requestId = raw.request.requestId;
        const envelope = generationSchema.parse(raw);
        const receipt = inbox.receive(envelope.request);
        requestId = receipt.requestId;
        generating = true;
        respond(await inbox.answer(envelope.request, runnerFactory(envelope.connection)));
      } else {
        respond(inbox.receive(raw));
      }
    } catch (error) {
      // Validation errors may contain input data; never echo request contents into diagnostics.
      respond({
        type: "error",
        requestId,
        message: generating
          ? modelErrorMessage(error)
          : error instanceof SyntaxError
            ? "请求 JSON 无效"
            : "Agent 未能接收请求，请检查消息和附件格式",
      });
    }
  }
  for await (const line of lines) {
    const work = dispatch(line);
    pending.add(work);
    void work.finally(() => pending.delete(work));
  }
  await Promise.all(pending);
}
