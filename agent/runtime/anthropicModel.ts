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

const ANTHROPIC_VERSION = "2023-06-01";

type AnthropicTextBlock = { type: "text"; text: string };
type AnthropicImageBlock = {
  type: "image";
  source: { type: "base64"; media_type: string; data: string } | { type: "url"; url: string };
};
type AnthropicToolUseBlock = {
  type: "tool_use";
  id: string;
  name: string;
  input: unknown;
};
type AnthropicToolResultBlock = {
  type: "tool_result";
  tool_use_id: string;
  content: string | Array<AnthropicTextBlock | AnthropicImageBlock>;
  is_error?: boolean;
};
type AnthropicContentBlock =
  | AnthropicTextBlock
  | AnthropicImageBlock
  | AnthropicToolUseBlock
  | AnthropicToolResultBlock;
type AnthropicMessage = {
  role: "user" | "assistant";
  content: AnthropicContentBlock[];
};

type AnthropicUsage = {
  input_tokens?: number;
  output_tokens?: number;
};
type AnthropicMessagePayload = {
  id: string;
  content: AnthropicContentBlock[];
  usage?: AnthropicUsage;
};
type AnthropicStreamEvent =
  | {
      type: "message_start";
      message: AnthropicMessagePayload;
    }
  | {
      type: "content_block_start";
      index: number;
      content_block: { type: string; [key: string]: unknown };
    }
  | {
      type: "content_block_delta";
      index: number;
      delta: { type: string; text?: string; partial_json?: string };
    }
  | {
      type: "message_delta";
      delta?: { stop_reason?: string | null };
      usage?: AnthropicUsage;
    }
  | { type: "content_block_stop"; index: number }
  | { type: "message_stop" }
  | { type: "ping" }
  | { type: "error"; error?: { message?: string; type?: string } };

type PendingContentBlock =
  | { type: "text"; itemId: string; text: string }
  | {
      type: "tool_use";
      itemId: string;
      callId: string;
      name: string;
      initialInput: unknown;
      partialJson: string;
    };
type StreamOutputItem = StreamEventResponseCompleted["response"]["output"][number];

function trimUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

export function anthropicMessagesUrl(baseUrl: string): string {
  const normalized = trimUrl(baseUrl);
  if (normalized.endsWith("/messages")) return normalized;
  if (normalized.endsWith("/v1")) return `${normalized}/messages`;
  return `${normalized}/v1/messages`;
}

export function anthropicAuthHeaders(baseUrl: string, apiKey: string): Record<string, string> {
  const host = new URL(baseUrl).hostname.toLowerCase();
  const firstParty =
    host === "api.anthropic.com" ||
    host.endsWith(".anthropic.com") ||
    (host.startsWith("bedrock-") && host.endsWith(".amazonaws.com"));
  return firstParty
    ? { "x-api-key": apiKey }
    : { "x-api-key": apiKey, Authorization: `Bearer ${apiKey}` };
}

function textBlock(text: string): AnthropicTextBlock {
  return { type: "text", text };
}

function imageBlock(value: unknown): AnthropicImageBlock | null {
  if (typeof value !== "string" || !value.trim()) return null;
  if (/^https?:\/\//i.test(value)) {
    return { type: "image", source: { type: "url", url: value } };
  }
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(value);
  if (!match) return null;
  return {
    type: "image",
    source: { type: "base64", media_type: match[1], data: match[2] },
  };
}

function userContent(item: UserMessageItem): AnthropicContentBlock[] {
  if (typeof item.content === "string") return [textBlock(item.content)];
  return item.content.flatMap((part): AnthropicContentBlock[] => {
    if (part.type === "input_text") return [textBlock(part.text)];
    if (part.type === "input_image" && part.image !== undefined) {
      const block = imageBlock(part.image);
      return block ? [block] : [];
    }
    if (part.type === "input_file") {
      return [textBlock(`[附件${part.filename ? ` ${part.filename}` : ""}]`)];
    }
    if (part.type === "audio") return [textBlock("[音频附件]")];
    return [];
  });
}

function assistantContent(item: AssistantMessageItem): AnthropicContentBlock[] {
  return item.content.flatMap((part): AnthropicContentBlock[] => {
    if (part.type === "output_text") return [textBlock(part.text)];
    if (part.type === "refusal") return [textBlock(part.refusal)];
    return [];
  });
}

function parseToolInput(argumentsText: string): unknown {
  if (!argumentsText.trim()) return {};
  try {
    return JSON.parse(argumentsText) as unknown;
  } catch {
    return {};
  }
}

function toolResultContent(
  output: FunctionCallResultItem["output"],
): string | Array<AnthropicTextBlock | AnthropicImageBlock> {
  if (typeof output === "string") return output;
  const parts = Array.isArray(output) ? output : [output];
  const content: Array<AnthropicTextBlock | AnthropicImageBlock> = [];
  for (const part of parts) {
    if (typeof part === "string") {
      content.push(textBlock(part));
      continue;
    }
    if (part.type === "text" || part.type === "input_text") {
      content.push(textBlock(part.text));
      continue;
    }
    if (part.type === "image" || part.type === "input_image") {
      const block = imageBlock(part.image);
      if (block) content.push(block);
    }
  }
  if (content.length > 0) return content;
  return JSON.stringify(output);
}

function appendMessage(
  messages: AnthropicMessage[],
  role: AnthropicMessage["role"],
  content: AnthropicContentBlock[],
): void {
  if (content.length === 0) return;
  const previous = messages.at(-1);
  if (previous?.role === role) {
    previous.content.push(...content);
    return;
  }
  messages.push({ role, content });
}

export function toAnthropicMessages(input: string | AgentInputItem[]): {
  messages: AnthropicMessage[];
  system: string[];
} {
  const messages: AnthropicMessage[] = [];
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
        appendMessage(messages, "user", userContent(item));
        continue;
      }
      appendMessage(messages, "assistant", assistantContent(item));
      continue;
    }
    if (item.type === "function_call") {
      appendMessage(messages, "assistant", [
        {
          type: "tool_use",
          id: item.callId,
          name: item.name,
          input: parseToolInput(item.arguments),
        },
      ]);
      continue;
    }
    if (item.type === "function_call_result") {
      appendMessage(messages, "user", [
        {
          type: "tool_result",
          tool_use_id: item.callId,
          content: toolResultContent(item.output),
          ...(item.status === "incomplete" ? { is_error: true } : {}),
        },
      ]);
    }
  }
  return { messages, system };
}

function anthropicToolChoice(
  choice: ModelRequest["modelSettings"]["toolChoice"],
  disableParallelToolUse: boolean,
): Record<string, unknown> | undefined {
  const effectiveChoice = choice ?? (disableParallelToolUse ? "auto" : undefined);
  if (effectiveChoice === undefined) return undefined;
  if (effectiveChoice === "none") return { type: "none" };
  const selected =
    effectiveChoice === "required"
      ? { type: "any" }
      : effectiveChoice === "auto"
        ? { type: "auto" }
        : { type: "tool", name: effectiveChoice };
  return disableParallelToolUse ? { ...selected, disable_parallel_tool_use: true } : selected;
}

export function buildAnthropicRequest(
  request: ModelRequest,
  model: string,
  stream: boolean,
): Record<string, unknown> {
  const converted = toAnthropicMessages(request.input);
  const system = [request.systemInstructions, ...converted.system].filter(Boolean).join("\n\n");
  const tools = request.tools.flatMap((tool) =>
    tool.type === "function"
      ? [
          {
            name: tool.name,
            ...(tool.description ? { description: tool.description } : {}),
            input_schema: tool.parameters,
          },
        ]
      : [],
  );
  const toolChoice =
    tools.length > 0
      ? anthropicToolChoice(
          request.modelSettings.toolChoice,
          request.modelSettings.parallelToolCalls === false,
        )
      : undefined;
  return {
    model,
    max_tokens: request.modelSettings.maxTokens ?? 4096,
    messages: converted.messages,
    stream,
    ...(system ? { system } : {}),
    ...(request.modelSettings.temperature !== undefined
      ? { temperature: request.modelSettings.temperature }
      : {}),
    ...(request.modelSettings.topP !== undefined ? { top_p: request.modelSettings.topP } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
  };
}

function providerError(body: string, status: number): Error {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } };
    if (typeof parsed.error?.message === "string") {
      return new Error(`Anthropic request failed (${status}): ${parsed.error.message}`);
    }
  } catch {
    // Fall through to a bounded plain-text error.
  }
  const message = body.trim().slice(0, 1_000);
  return new Error(`Anthropic request failed (${status})${message ? `: ${message}` : ""}`);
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

function parseSseEvent(data: string): AnthropicStreamEvent {
  try {
    return JSON.parse(data) as AnthropicStreamEvent;
  } catch {
    throw new Error("Anthropic returned an invalid stream event");
  }
}

function outputFromContent(
  content: AnthropicContentBlock[],
  messageId: string,
): StreamOutputItem[] {
  const text = content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  const output: StreamOutputItem[] = [];
  if (text) {
    output.push({
      id: `${messageId}:message`,
      type: "message",
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text }],
    });
  }
  for (const [index, block] of content.entries()) {
    if (block.type !== "tool_use") continue;
    output.push({
      id: `${messageId}:tool:${index}`,
      type: "function_call",
      callId: block.id,
      name: block.name,
      arguments: JSON.stringify(block.input ?? {}),
      status: "completed",
    });
  }
  return output;
}

function streamResponseFromContent(
  messageId: string,
  content: AnthropicContentBlock[],
  usage: AnthropicUsage = {},
): StreamEventResponseCompleted["response"] {
  return {
    id: messageId,
    usage: {
      requests: 1,
      inputTokens: usage.input_tokens ?? 0,
      outputTokens: usage.output_tokens ?? 0,
      totalTokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
    },
    output: outputFromContent(content, messageId),
  };
}

async function* streamPayload(
  payloadEvents: AsyncIterable<AnthropicStreamEvent>,
): AsyncGenerator<StreamEvent> {
  let messageId = "";
  let inputTokens = 0;
  let outputTokens = 0;
  let started = false;
  const blocks = new Map<number, PendingContentBlock>();
  for await (const event of payloadEvents) {
    if (event.type === "message_start") {
      messageId = event.message.id;
      inputTokens = event.message.usage?.input_tokens ?? 0;
      outputTokens = event.message.usage?.output_tokens ?? 0;
      if (!started) {
        started = true;
        yield { type: "response_started" };
      }
      continue;
    }
    if (event.type === "content_block_start") {
      const block = event.content_block;
      if (block.type === "text") {
        blocks.set(event.index, {
          type: "text",
          itemId: `${messageId}:text:${event.index}`,
          text: typeof block.text === "string" ? block.text : "",
        });
      } else if (block.type === "tool_use") {
        blocks.set(event.index, {
          type: "tool_use",
          itemId: `${messageId}:tool:${event.index}`,
          callId: typeof block.id === "string" ? block.id : `tool-${event.index}`,
          name: typeof block.name === "string" ? block.name : "",
          initialInput: block.input ?? {},
          partialJson: "",
        });
      }
      continue;
    }
    if (event.type === "content_block_delta") {
      const block = blocks.get(event.index);
      if (block?.type === "text" && event.delta.type === "text_delta" && event.delta.text) {
        block.text += event.delta.text;
        yield { type: "output_text_delta", itemId: block.itemId, delta: event.delta.text };
      } else if (
        block?.type === "tool_use" &&
        event.delta.type === "input_json_delta" &&
        event.delta.partial_json
      ) {
        block.partialJson += event.delta.partial_json;
      }
      continue;
    }
    if (event.type === "message_delta") {
      outputTokens = event.usage?.output_tokens ?? outputTokens;
      continue;
    }
    if (event.type === "error") {
      throw new Error(event.error?.message ?? "Anthropic stream failed");
    }
    if (event.type === "message_stop") {
      const content: AnthropicContentBlock[] = [...blocks.entries()]
        .sort(([left], [right]) => left - right)
        .flatMap(([, block]): AnthropicContentBlock[] => {
          if (block.type === "text") return [textBlock(block.text)];
          return [
            {
              type: "tool_use",
              id: block.callId,
              name: block.name,
              input: block.partialJson ? parseToolInput(block.partialJson) : block.initialInput,
            },
          ];
        });
      yield {
        type: "response_done",
        response: streamResponseFromContent(messageId, content, {
          input_tokens: inputTokens,
          output_tokens: outputTokens,
        }),
      };
      return;
    }
  }
  throw new Error("Anthropic stream ended before the response completed");
}

async function* jsonPayload(payload: AnthropicMessagePayload): AsyncGenerator<StreamEvent> {
  yield { type: "response_started" };
  const text = payload.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  if (text) yield { type: "output_text_delta", delta: text };
  yield {
    type: "response_done",
    response: streamResponseFromContent(payload.id, payload.content, payload.usage),
  };
}

export class AnthropicMessagesModel implements Model {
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
    throw new Error("Anthropic response completed without a result");
  }

  async *getStreamedResponse(request: ModelRequest): AsyncIterable<StreamEvent> {
    const response = await fetch(anthropicMessagesUrl(this.#baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        "anthropic-version": ANTHROPIC_VERSION,
        ...anthropicAuthHeaders(this.#baseUrl, this.#apiKey),
      },
      body: JSON.stringify(buildAnthropicRequest(request, this.#model, true)),
      signal: request.signal,
    });
    if (!response.ok) throw providerError(await response.text(), response.status);
    if (!response.body) throw new Error("Anthropic returned an empty response");
    if (response.headers.get("content-type")?.includes("application/json")) {
      const payload = (await response.json()) as AnthropicMessagePayload;
      yield* jsonPayload(payload);
      return;
    }
    yield* streamPayload(
      (async function* () {
        for await (const data of readSseData(response.body!)) yield parseSseEvent(data);
      })(),
    );
  }
}

export class AnthropicProvider implements ModelProvider {
  readonly #apiKey: string;
  readonly #baseUrl: string;

  constructor(options: { apiKey: string; baseURL: string }) {
    this.#apiKey = options.apiKey;
    this.#baseUrl = options.baseURL;
  }

  getModel(modelName?: string): Model {
    if (!modelName) throw new Error("Anthropic model is required");
    return new AnthropicMessagesModel({
      apiKey: this.#apiKey,
      baseURL: this.#baseUrl,
      model: modelName,
    });
  }
}
