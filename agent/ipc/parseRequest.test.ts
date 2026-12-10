import { expect, it } from "vite-plus/test";
import { parseRequest } from "./parseRequest.ts";

// 验证非法 JSON 和不完整请求会被拒绝，且只返回可安全关联的请求标识。
it("rejects malformed requests without exposing their contents", () => {
  expect(parseRequest("not json")).toEqual({ command: null, requestId: null });
  expect(
    parseRequest(
      JSON.stringify({
        type: "generate",
        request: { requestId: "request-1" },
        connection: { apiKey: "secret" },
      }),
    ),
  ).toEqual({ command: null, requestId: "request-1" });
});

it("forwards supported locales and rejects invalid locale values", () => {
  const command = {
    type: "generate",
    request: {
      type: "send",
      requestId: "request-1",
      conversationId: "conversation",
      photoId: "photo",
      prompt: "Adjust the color",
      model: { providerId: "provider", accountId: "account", modelId: "model" },
      teachingMode: false,
      attachments: [],
    },
    connection: { apiKey: "test", baseURL: "https://example.test/v1" },
  };
  for (const locale of [undefined, "zh-CN", "zh-TW", "en", "ja"]) {
    const input = { ...command, request: { ...command.request, locale } };
    expect(parseRequest(JSON.stringify(input))).toEqual({
      command: input,
      requestId: "request-1",
    });
  }
  const responses = {
    ...command,
    connection: { ...command.connection, protocol: "openai-responses" },
  };
  expect(parseRequest(JSON.stringify(responses))).toEqual({
    command: responses,
    requestId: "request-1",
  });
  expect(
    parseRequest(
      JSON.stringify({
        ...responses,
        connection: { ...responses.connection, protocol: "anthropic" },
      }),
    ),
  ).toEqual({
    command: {
      ...responses,
      connection: { ...responses.connection, protocol: "anthropic" },
    },
    requestId: "request-1",
  });
  const gemini = {
    ...command,
    connection: { ...command.connection, protocol: "gemini" },
  };
  expect(parseRequest(JSON.stringify(gemini))).toEqual({
    command: gemini,
    requestId: "request-1",
  });
  expect(
    parseRequest(
      JSON.stringify({
        ...command,
        request: { ...command.request, locale: "de" },
      }),
    ),
  ).toEqual({ command: null, requestId: "request-1" });
});
