import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  modelProvider: vi.fn(),
  runner: vi.fn(),
}));

vi.mock("@openai/agents", () => ({
  Usage: class {
    constructor(options: unknown) {
      void options;
    }
  },
  OpenAIProvider: class {
    constructor(options: unknown) {
      mocks.modelProvider(options);
    }
  },
  Runner: class {
    constructor(options: unknown) {
      mocks.runner(options);
    }
  },
}));

import { createModelRunner } from "./modelRunner.ts";

beforeEach(() => {
  vi.clearAllMocks();
});

it.each([
  ["openai-chat", false],
  ["openai-responses", true],
] as const)("routes %s requests through the matching OpenAI protocol", (protocol, useResponses) => {
  createModelRunner(
    {
      apiKey: "test-key",
      baseURL: "https://models.example.com/v1",
      protocol,
    },
    "chat-model",
  );
  expect(mocks.modelProvider).toHaveBeenCalledWith({
    apiKey: "test-key",
    baseURL: "https://models.example.com/v1",
    useResponses,
  });
});

it("routes Anthropic requests through the Anthropic Messages adapter", () => {
  createModelRunner(
    {
      apiKey: "test-key",
      baseURL: "https://api.anthropic.com/v1",
      protocol: "anthropic",
    },
    "claude-test",
  );
  expect(mocks.modelProvider).not.toHaveBeenCalled();
  const options = mocks.runner.mock.calls[0]?.[0] as {
    modelProvider: { constructor: { name: string } };
  };
  expect(options.modelProvider.constructor.name).toBe("AnthropicProvider");
});

it("routes Gemini requests through the Gemini generateContent adapter", () => {
  createModelRunner(
    {
      apiKey: "test-key",
      baseURL: "https://generativelanguage.googleapis.com/v1beta",
      protocol: "gemini",
    },
    "gemini-test",
  );
  expect(mocks.modelProvider).not.toHaveBeenCalled();
  const options = mocks.runner.mock.calls[0]?.[0] as {
    modelProvider: { constructor: { name: string } };
  };
  expect(options.modelProvider.constructor.name).toBe("GeminiProvider");
});
