import type { ModelRequest, StreamEvent } from "@openai/agents";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  GeminiGenerateContentModel,
  buildGeminiRequest,
  geminiGenerateContentUrl,
} from "./geminiModel.ts";

function modelRequest(overrides: Partial<ModelRequest> = {}): ModelRequest {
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
      topP: 0.9,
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
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("maps Rawer messages, images and tools to native Gemini requests", () => {
  expect(
    geminiGenerateContentUrl("https://generativelanguage.googleapis.com/v1beta/", "gemini-test"),
  ).toBe(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse",
  );
  expect(geminiGenerateContentUrl("https://example.com/v1beta/models", "models/gemini-test")).toBe(
    "https://example.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse",
  );

  expect(buildGeminiRequest(modelRequest())).toEqual({
    systemInstruction: { parts: [{ text: "Follow the photo context." }] },
    contents: [
      {
        role: "user",
        parts: [
          { text: "Adjust the shadows." },
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: "cHJldmlldw==",
            },
          },
        ],
      },
    ],
    tools: [
      {
        functionDeclarations: [
          {
            name: "adjust",
            description: "Apply an adjustment",
            parameters: {
              type: "object",
              properties: { amount: { type: "number" } },
              required: ["amount"],
            },
          },
        ],
      },
    ],
    toolConfig: {
      functionCallingConfig: {
        mode: "AUTO",
        allowParallelCalls: false,
      },
    },
    generationConfig: {
      maxOutputTokens: 2_048,
      temperature: 0.2,
      topP: 0.9,
    },
  });
});

it("maps function calls and results back into Gemini history", () => {
  const request = modelRequest({
    input: [
      {
        type: "function_call",
        callId: "call-1",
        name: "adjust",
        arguments: '{"amount":2}',
        status: "completed",
      },
      {
        type: "function_call_result",
        callId: "call-1",
        name: "adjust",
        output: "Applied",
        status: "completed",
      },
    ],
    modelSettings: {
      toolChoice: "adjust",
      parallelToolCalls: true,
    },
  });

  expect(buildGeminiRequest(request)).toMatchObject({
    contents: [
      {
        role: "model",
        parts: [{ functionCall: { name: "adjust", args: { amount: 2 } } }],
      },
      {
        role: "user",
        parts: [{ functionResponse: { name: "adjust", response: { result: "Applied" } } }],
      },
    ],
    toolConfig: {
      functionCallingConfig: {
        mode: "ANY",
        allowedFunctionNames: ["adjust"],
      },
    },
  });
});

it("streams native Gemini text and function calls into Agent events", async () => {
  const sse = [
    `data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Working" }] } }],
    })}\n\n`,
    `data: ${JSON.stringify({
      candidates: [
        {
          content: { parts: [{ functionCall: { name: "adjust", args: { amount: 2 } } }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 12,
        candidatesTokenCount: 6,
        thoughtsTokenCount: 2,
        totalTokenCount: 20,
      },
    })}\n\n`,
  ].join("");
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(sse, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const model = new GeminiGenerateContentModel({
    apiKey: "test-secret",
    baseURL: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-test",
  });
  const events: StreamEvent[] = [];
  for await (const item of model.getStreamedResponse(modelRequest())) events.push(item);

  expect(events.map(({ type }) => type)).toEqual([
    "response_started",
    "output_text_delta",
    "response_done",
  ]);
  expect(events[1]).toMatchObject({
    type: "output_text_delta",
    delta: "Working",
  });
  const completed = events[2];
  expect(completed?.type).toBe("response_done");
  if (completed?.type !== "response_done") throw new Error("missing completed event");
  expect(completed.response.usage).toMatchObject({
    inputTokens: 12,
    outputTokens: 8,
    totalTokens: 20,
  });
  expect(completed.response.output).toEqual([
    expect.objectContaining({
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text: "Working" }],
    }),
    expect.objectContaining({
      type: "function_call",
      name: "adjust",
      arguments: '{"amount":2}',
    }),
  ]);
  expect(fetchMock).toHaveBeenCalledWith(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse",
    expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({
        "x-goog-api-key": "test-secret",
      }),
    }),
  );
});
