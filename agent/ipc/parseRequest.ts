import type { AgentGenerateRequest } from "@rawer/shared";
import { generateSchema, sendSchema } from "../schemas/index.ts";

type ParsedRequest =
  | { command: AgentGenerateRequest; requestId: string }
  | { command: null; requestId: string | null };

export function parseRequest(line: string): ParsedRequest {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return { command: null, requestId: null };
  }
  const request = (value as { request?: { requestId?: unknown } } | null)?.request;
  const requestId = sendSchema.shape.requestId.safeParse(request?.requestId).data ?? null;
  const parsed = generateSchema.safeParse(value);
  return parsed.success
    ? { command: parsed.data, requestId: parsed.data.request.requestId }
    : { command: null, requestId };
}
