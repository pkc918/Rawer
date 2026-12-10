import { randomUUID } from "node:crypto";
import {
  Usage,
  type AgentInputItem,
  type AssistantMessageItem,
  type FunctionCallResultItem,
  type Model,
  type ModelProvider,
  type ModelRequest,
  type ModelResponse,
  type StreamEvent,
  type StreamEventResponseCompleted,
  type UserMessageItem,
} from "@openai/agents";

type GeminiInlineData = {
  mimeType: string;
  data: string;
};
type GeminiFileData = {
  mimeType: string;
  fileUri: string;
};
type GeminiFunctionCall = {
  id?: string;
  name: string;
  args?: unknown;
};
type GeminiPart =
  | { text: string; thought?: boolean }
  | { inlineData: GeminiInlineData }
  | { fileData: GeminiFileData }
  | { functionCall: GeminiFunctionCall }
  | { functionResponse: { name: string; response: unknown } };
type GeminiContent = {
  role: "user" | "model";
  parts: GeminiPart[];
};
type GeminiUsageMetadata = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
};
type GeminiCandidate = {
  content?: {
    parts?: GeminiPart[];
  };
  finishReason?: string;
};
type GeminiResponse = {
  responseId?: string;
  candidates?: GeminiCandidate[];
  promptFeedback?: {
    blockReason?: string;
  };
  usageMetadata?: GeminiUsageMetadata;
  error?: {
    message?: string;
  };
};
type StreamOutputItem = StreamEventResponseCompleted["response"]["output"][number];
type GeminiUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};
const blockedFinishReasons = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT"]);

function trimUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

export function geminiGenerateContentUrl(baseUrl: string, model: string): string {
  const normalized = trimUrl(baseUrl);
  const modelId = model.trim().replace(/^models\//, "");
  if (!modelId) throw new Error("Gemini model is required");
  const encodedModel = encodeURIComponent(modelId);
  const path = normalized.endsWith("/models")
    ? `${normalized}/${encodedModel}`
    : `${normalized}/models/${encodedModel}`;
  return `${path}:streamGenerateContent?alt=sse`;
}

function textPart(text: string): GeminiPart {
  return { text };
}

function imagePart(value: unknown): GeminiPart | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const dataUrl = /^data:([^;,]+);base64,([\s\S]+)$/.exec(value);
  if (dataUrl) {
    return {
      inlineData: {
        mimeType: dataUrl[1],
        data: dataUrl[2],
      },
    };
  }
  if (/^https?:\/\//i.test(value)) {
    return {
      fileData: {
        mimeType: "image/jpeg",
        fileUri: value,
      },
    };
  }
  return null;
}

function userParts(item: UserMessageItem): GeminiPart[] {
  if (typeof item.content === "string") return [textPart(item.content)];
  return item.content.flatMap((part): GeminiPart[] => {
    if (part.type === "input_text") return [textPart(part.text)];
    if (part.type === "input_image" && part.image !== undefined) {
      const image = imagePart(part.image);
      return image ? [image] : [];
    }
    if (part.type === "input_file") {
      return [textPart(`[附件${part.filename ? ` ${part.filename}` : ""}]`)];
    }
    if (part.type === "audio") return [textPart("[音频附件]")];
    return [];
  });
}

function assistantParts(item: AssistantMessageItem): GeminiPart[] {
  return item.content.flatMap((part): GeminiPart[] => {
    if (part.type === "output_text") return [textPart(part.text)];
    if (part.type === "refusal") return [textPart(part.refusal)];
    return [];
  });
}

function parseToolArguments(argumentsText: string): unknown {
  if (!argumentsText.trim()) return {};
  try {
    return JSON.parse(argumentsText) as unknown;
  } catch {
    return {};
  }
}

function toolOutputValue(output: FunctionCallResultItem["output"]): unknown {
  if (typeof output === "string") return output;
  const parts = Array.isArray(output) ? output : [output];
  return parts.flatMap((part): unknown[] => {
    if (typeof part === "string") return [part];
    if (part.type === "text" || part.type === "input_text") return [part.text];
    if (part.type === "image" || part.type === "input_image") return ["[图片结果]"];
    if (part.type === "file") return ["[文件结果]"];
    return [];
  });
}

function geminiToolSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(geminiToolSchema);
  if (!value || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "$schema" || key === "additionalProperties") continue;
    if (key === "properties" && child && typeof child === "object" && !Array.isArray(child)) {
      result.properties = Object.fromEntries(
        Object.entries(child).map(([name, schema]) => [name, geminiToolSchema(schema)]),
      );
      continue;
    }
    result[key] = geminiToolSchema(child);
  }
  return result;
}

function appendContent(
  contents: GeminiContent[],
  role: GeminiContent["role"],
  parts: GeminiPart[],
): void {
  if (parts.length === 0) return;
  const previous = contents.at(-1);
  if (previous?.role === role) {
    previous.parts.push(...parts);
    return;
  }
  contents.push({ role, parts });
}

export function toGeminiContents(input: string | AgentInputItem[]): {
  contents: GeminiContent[];
  system: string[];
} {
  const contents: GeminiContent[] = [];
  const system: string[] = [];
  const items =
    typeof input === "string"
      ? [
          {
            role: "user" as const,
            content: [{ type: "input_text" as const, text: input }],
          },
        ]
      : input;
  for (const item of items) {
    if ("role" in item) {
      if (item.role === "system") {
        system.push(item.content);
        continue;
      }
      if (item.role === "user") {
        appendContent(contents, "user", userParts(item));
        continue;
      }
      appendContent(contents, "model", assistantParts(item));
      continue;
    }
    if (item.type === "function_call") {
      appendContent(contents, "model", [
        {
          functionCall: {
            name: item.name,
            args: parseToolArguments(item.arguments),
          },
        },
      ]);
      continue;
    }
    if (item.type === "function_call_result") {
      appendContent(contents, "user", [
        {
          functionResponse: {
            name: item.name,
            response: { result: toolOutputValue(item.output) },
          },
        },
      ]);
    }
  }
  return { contents, system };
}

function geminiToolConfig(
  choice: ModelRequest["modelSettings"]["toolChoice"],
  parallelToolCalls: boolean | undefined,
): Record<string, unknown> | undefined {
  if (choice === undefined && parallelToolCalls !== false) return undefined;
  const mode =
    choice === undefined || choice === "auto"
      ? "AUTO"
      : choice === "none"
        ? "NONE"
        : choice === "required" || choice !== undefined
          ? "ANY"
          : undefined;
  return {
    functionCallingConfig: {
      mode,
      ...(choice && choice !== "auto" && choice !== "required" && choice !== "none"
        ? { allowedFunctionNames: [choice] }
        : {}),
      ...(parallelToolCalls === false ? { allowParallelCalls: false } : {}),
    },
  };
}

export function buildGeminiRequest(request: ModelRequest): Record<string, unknown> {
  const converted = toGeminiContents(request.input);
  const system = [request.systemInstructions, ...converted.system].filter(Boolean).join("\n\n");
  const declarations = request.tools.flatMap((tool) =>
    tool.type === "function"
      ? [
          {
            name: tool.name,
            ...(tool.description ? { description: tool.description } : {}),
            parameters: geminiToolSchema(tool.parameters),
          },
        ]
      : [],
  );
  const toolConfig =
    declarations.length > 0
      ? geminiToolConfig(request.modelSettings.toolChoice, request.modelSettings.parallelToolCalls)
      : undefined;
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents: converted.contents,
    ...(declarations.length > 0 ? { tools: [{ functionDeclarations: declarations }] } : {}),
    ...(toolConfig ? { toolConfig } : {}),
    generationConfig: {
      maxOutputTokens: request.modelSettings.maxTokens ?? 4096,
      ...(request.modelSettings.temperature !== undefined
        ? { temperature: request.modelSettings.temperature }
        : {}),
      ...(request.modelSettings.topP !== undefined ? { topP: request.modelSettings.topP } : {}),
    },
  };
}

function providerError(body: string, status: number): Error {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } };
    if (typeof parsed.error?.message === "string") {
      return new Error(`Gemini request failed (${status}): ${parsed.error.message}`);
    }
  } catch {
    // Fall through to a bounded plain-text error.
  }
  const message = body.trim().slice(0, 1_000);
  return new Error(`Gemini request failed (${status})${message ? `: ${message}` : ""}`);
}

async function* readSseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let dataLines: string[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, "");
        buffer = buffer.slice(newline + 1);
        if (line === "") {
          if (dataLines.length > 0) yield dataLines.join("\n");
          dataLines = [];
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
        newline = buffer.indexOf("\n");
      }
      if (done) break;
    }
    if (dataLines.length > 0) yield dataLines.join("\n");
  } finally {
    reader.releaseLock();
  }
}

function parseSseEvent(data: string): GeminiResponse | null {
  if (data.trim() === "[DONE]") return null;
  try {
    return JSON.parse(data) as GeminiResponse;
  } catch {
    throw new Error("Gemini returned an invalid stream event");
  }
}

function usageFromMetadata(
  metadata: GeminiUsageMetadata | undefined,
  previous: GeminiUsage,
): GeminiUsage {
  if (!metadata) return previous;
  const inputTokens = metadata.promptTokenCount ?? previous.inputTokens;
  const outputTokens =
    metadata.candidatesTokenCount === undefined && metadata.thoughtsTokenCount === undefined
      ? previous.outputTokens
      : (metadata.candidatesTokenCount ?? 0) + (metadata.thoughtsTokenCount ?? 0);
  return {
    inputTokens,
    outputTokens,
    totalTokens: metadata.totalTokenCount ?? inputTokens + outputTokens,
  };
}

function responseFromParts(
  responseId: string,
  text: string,
  calls: GeminiFunctionCall[],
  usage: GeminiUsage,
): StreamEventResponseCompleted["response"] {
  const output: StreamOutputItem[] = [];
  if (text) {
    output.push({
      id: `${responseId}:message`,
      type: "message",
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text }],
    });
  }
  for (const [index, call] of calls.entries()) {
    output.push({
      id: `${responseId}:tool:${index}`,
      type: "function_call",
      callId: call.id ?? `${responseId}:call:${index}`,
      name: call.name,
      arguments: JSON.stringify(call.args ?? {}),
      status: "completed",
    });
  }
  return {
    id: responseId,
    usage: {
      requests: 1,
      ...usage,
    },
    output,
  };
}

function appendPayloadParts(
  payload: GeminiResponse,
  textState: { text: string },
  calls: GeminiFunctionCall[],
): string {
  let delta = "";
  for (const candidate of payload.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if ("text" in part && part.thought !== true) {
        textState.text += part.text;
        delta += part.text;
      }
      if ("functionCall" in part && part.functionCall.name) {
        calls.push(part.functionCall);
      }
    }
  }
  return delta;
}

async function* jsonPayload(payload: GeminiResponse): AsyncGenerator<StreamEvent> {
  if (payload.error?.message) throw new Error(payload.error.message);
  const responseId = payload.responseId ?? randomUUID();
  const textState = { text: "" };
  const calls: GeminiFunctionCall[] = [];
  const delta = appendPayloadParts(payload, textState, calls);
  yield { type: "response_started" };
  if (delta) yield { type: "output_text_delta", itemId: `${responseId}:text`, delta };
  yield {
    type: "response_done",
    response: responseFromParts(
      responseId,
      textState.text,
      calls,
      usageFromMetadata(payload.usageMetadata, {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      }),
    ),
  };
}

async function* streamPayload(
  payloadEvents: AsyncIterable<GeminiResponse>,
): AsyncGenerator<StreamEvent> {
  const responseId = randomUUID();
  const textState = { text: "" };
  const calls: GeminiFunctionCall[] = [];
  let usage: GeminiUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let promptBlockReason: string | undefined;
  let finishReason: string | undefined;
  let receivedPayload = false;
  yield { type: "response_started" };
  for await (const payload of payloadEvents) {
    receivedPayload = true;
    if (payload.error?.message) throw new Error(payload.error.message);
    promptBlockReason = payload.promptFeedback?.blockReason ?? promptBlockReason;
    usage = usageFromMetadata(payload.usageMetadata, usage);
    const delta = appendPayloadParts(payload, textState, calls);
    if (delta) yield { type: "output_text_delta", itemId: `${responseId}:text`, delta };
    finishReason = payload.candidates?.[0]?.finishReason ?? finishReason;
  }
  if (!receivedPayload) throw new Error("Gemini returned an empty response");
  if (promptBlockReason || (finishReason && blockedFinishReasons.has(finishReason))) {
    throw new Error(`Gemini blocked the response (${promptBlockReason ?? finishReason})`);
  }
  yield {
    type: "response_done",
    response: responseFromParts(responseId, textState.text, calls, usage),
  };
}

export class GeminiGenerateContentModel implements Model {
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #model: string;

  constructor(options: { apiKey: string; baseURL: string; model: string }) {
    this.#apiKey = options.apiKey;
    this.#baseUrl = options.baseURL;
    this.#model = options.model;
  }

  async getResponse(request: ModelRequest): Promise<ModelResponse> {
    for await (const event of this.getStreamedResponse(request)) {
      if (event.type === "response_done") {
        return {
          usage: new Usage(event.response.usage),
          output: event.response.output,
          responseId: event.response.id,
          ...(event.response.requestId ? { requestId: event.response.requestId } : {}),
        };
      }
    }
    throw new Error("Gemini response completed without a result");
  }

  async *getStreamedResponse(request: ModelRequest): AsyncIterable<StreamEvent> {
    const response = await fetch(geminiGenerateContentUrl(this.#baseUrl, this.#model), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        "x-goog-api-key": this.#apiKey,
      },
      body: JSON.stringify(buildGeminiRequest(request)),
      signal: request.signal,
    });
    if (!response.ok) throw providerError(await response.text(), response.status);
    if (!response.body) throw new Error("Gemini returned an empty response");
    if (response.headers.get("content-type")?.includes("application/json")) {
      const payload = (await response.json()) as GeminiResponse;
      yield* jsonPayload(payload);
      return;
    }
    yield* streamPayload(
      (async function* () {
        for await (const data of readSseData(response.body!)) {
          const payload = parseSseEvent(data);
          if (payload) yield payload;
        }
      })(),
    );
  }
}

export class GeminiProvider implements ModelProvider {
  readonly #apiKey: string;
  readonly #baseUrl: string;

  constructor(options: { apiKey: string; baseURL: string }) {
    this.#apiKey = options.apiKey;
    this.#baseUrl = options.baseURL;
  }

  getModel(modelName?: string): Model {
    if (!modelName) throw new Error("Gemini model is required");
    return new GeminiGenerateContentModel({
      apiKey: this.#apiKey,
      baseURL: this.#baseUrl,
      model: modelName,
    });
  }
}
