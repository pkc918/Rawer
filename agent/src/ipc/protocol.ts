import { z } from "zod";
import type { AgentCommand } from "@shared/agent-protocol.ts";
import { parseAgentRequest } from "@agent/ipc/request.ts";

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

export class AgentProtocolError extends Error {
  readonly requestId: string | null;

  constructor(requestId: string | null, message: string) {
    super(message);
    this.requestId = requestId;
  }
}

function readRequestId(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  if ("type" in raw && raw.type === "generate" && "request" in raw) {
    return readRequestId(raw.request);
  }
  return "requestId" in raw && typeof raw.requestId === "string" ? raw.requestId : null;
}

/** Decode untrusted JSON once. Validation errors must never echo input or credentials. */
export function parseAgentCommand(line: string): AgentCommand {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    throw new AgentProtocolError(null, "请求 JSON 无效");
  }
  const requestId = readRequestId(raw);
  try {
    if (raw && typeof raw === "object" && "type" in raw && raw.type === "generate") {
      const envelope = generationSchema.parse(raw);
      return { ...envelope, request: parseAgentRequest(envelope.request) };
    }
    return parseAgentRequest(raw);
  } catch {
    throw new AgentProtocolError(requestId, "Agent 未能接收请求，请检查消息和附件格式");
  }
}
