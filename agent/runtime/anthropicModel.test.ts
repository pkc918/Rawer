import type { ModelRequest, StreamEvent } from "@openai/agents";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  AnthropicMessagesModel,
  anthropicAuthHeaders,
  anthropicMessagesUrl,
  buildAnthropicRequest,
} from "./anthropicModel.ts";

function modelRequest(): ModelRequest {
  return {
    systemInstructions: "Follow the photo context.",
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: "Adjust the shadows." },
          {
            type: "input_image",
            image: "data:image/jpeg;base64,cHJldmlldw==",
          },
        ],
      },
    ],
    modelSettings: {
      maxTokens: 2_048,
      temperature: 0.2,
      toolChoice: "auto",
      parallelToolCalls: false,
    },
    tools: [
      {
        type: "function",
        name: "adjust",
        description: "Apply an adjustment",
        parameters: {
          type: "object",
          properties: { amount: { type: "number" as const } },
          required: ["amount"],
          additionalProperties: false,
        },
        strict: false,
      },
    ],
    handoffs: [],
    outputType: "text",
    tracing: false,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("maps Rawer messages, images and tools to the Anthropic Messages format", () => {
  expect(anthropicMessagesUrl("https://api.anthropic.com/v1/")).toBe(
    "https://api.anthropic.com/v1/messages",
  );
  expect(anthropicMessagesUrl("https://api.anthropic.com")).toBe(
    "https://api.anthropic.com/v1/messages",
  );
  expect(anthropicMessagesUrl("https://api.deepseek.com/anthropic")).toBe(
    "https://api.deepseek.com/anthropic/v1/messages",
  );
  expect(anthropicAuthHeaders("https://api.anthropic.com", "test-secret")).toEqual({
    "x-api-key": "test-secret",
  });
  expect(anthropicAuthHeaders("https://api.deepseek.com/anthropic", "test-secret")).toEqual({
    "x-api-key": "test-secret",
    Authorization: "Bearer test-secret",
  });
  expect(buildAnthropicRequest(modelRequest(), "claude-test", true)).toEqual({
    model: "claude-test",
    max_tokens: 2_048,
    system: "Follow the photo context.",
    temperature: 0.2,
    stream: true,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "Adjust the shadows." },
          {
            type: "image",
            source: {
              type: "base64",
              media_type: "image/jpeg",
              data: "cHJldmlldw==",
            },
          },
        ],
      },
    ],
    tools: [
      {
        name: "adjust",
        description: "Apply an adjustment",
        input_schema: {
          type: "object",
          properties: { amount: { type: "number" as const } },
          required: ["amount"],
          additionalProperties: false,
        },
      },
    ],
    tool_choice: { type: "auto", disable_parallel_tool_use: true },
  });
});

it("streams Anthropic text and function calls into Agent stream events", async () => {
  const event = (type: string, data: unknown) =>
    `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  const sse = [
    event("message_start", {
      type: "message_start",
      message: {
        id: "msg_test",
        content: [],
        usage: { input_tokens: 12, output_tokens: 0 },
      },
    }),
    event("content_block_start", {
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" },
    }),
    event("content_block_delta", {
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: "Working" },
    }),
    event("content_block_stop", { type: "content_block_stop", index: 0 }),
    event("content_block_start", {
      type: "content_block_start",
      index: 1,
      content_block: { type: "tool_use", id: "toolu_test", name: "adjust", input: {} },
    }),
    event("content_block_delta", {
      type: "content_block_delta",
      index: 1,
      delta: { type: "input_json_delta", partial_json: '{"amount":2}' },
    }),
    event("content_block_stop", { type: "content_block_stop", index: 1 }),
    event("message_delta", {
      type: "message_delta",
      delta: { stop_reason: "tool_use" },
      usage: { output_tokens: 8 },
    }),
    event("message_stop", { type: "message_stop" }),
  ].join("");
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(sse, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const model = new AnthropicMessagesModel({
    apiKey: "test-secret",
    baseURL: "https://api.anthropic.com/v1",
    model: "claude-test",
  });
  const events: StreamEvent[] = [];
  for await (const item of model.getStreamedResponse(modelRequest())) events.push(item);

  expect(events.map(({ type }) => type)).toEqual([
    "response_started",
    "output_text_delta",
    "response_done",
  ]);
  expect(events[1]).toEqual({
    type: "output_text_delta",
    itemId: "msg_test:text:0",
    delta: "Working",
  });
  const completed = events[2];
  expect(completed?.type).toBe("response_done");
  if (completed?.type !== "response_done") throw new Error("missing completed event");
  expect(completed.response.usage).toMatchObject({ inputTokens: 12, outputTokens: 8 });
  expect(completed.response.output).toEqual([
    expect.objectContaining({
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text: "Working" }],
    }),
    expect.objectContaining({
      type: "function_call",
      callId: "toolu_test",
      name: "adjust",
      arguments: '{"amount":2}',
    }),
  ]);
  expect(fetchMock).toHaveBeenCalledWith(
    "https://api.anthropic.com/v1/messages",
    expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({
        "anthropic-version": "2023-06-01",
        "x-api-key": "test-secret",
      }),
    }),
  );
});
