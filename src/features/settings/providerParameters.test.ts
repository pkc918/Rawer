import { describe, expect, it } from "vite-plus/test";
import { normalizeCustomProviderDraft } from "./providerParameters";

function draft(overrides: Partial<Parameters<typeof normalizeCustomProviderDraft>[0]> = {}) {
  return {
    providerName: "Local AI",
    accountName: "Personal",
    protocol: "openai-chat" as const,
    baseUrl: "https://ai.example.com/v1/",
    apiKey: "test-secret",
    ...overrides,
  };
}

describe("custom provider parameters", () => {
  it("normalizes URLs, names, and the API key", () => {
    expect(normalizeCustomProviderDraft(draft())).toEqual({
      providerName: "Local AI",
      accountName: "Personal",
      protocol: "openai-chat",
      baseUrl: "https://ai.example.com/v1",
      modelDiscoveryUrl: "https://ai.example.com/v1/models",
      apiKey: "test-secret",
    });
  });

  it("allows HTTP only for loopback hosts", () => {
    expect(
      normalizeCustomProviderDraft(
        draft({
          baseUrl: "http://localhost:11434/v1",
        }),
      ).baseUrl,
    ).toBe("http://localhost:11434/v1");
    expect(() => normalizeCustomProviderDraft(draft({ baseUrl: "http://example.com/v1" }))).toThrow(
      "请输入有效的供应商地址",
    );
  });

  it("rejects credentials in URLs and unsupported URL fields", () => {
    for (const baseUrl of [
      "https://user:secret@example.com/v1",
      "https://example.com/v1?token=secret",
      "file:///tmp/model",
    ]) {
      expect(() => normalizeCustomProviderDraft(draft({ baseUrl }))).toThrow(
        "请输入有效的供应商地址",
      );
    }
  });

  it.each([
    ["openai-chat", "https://ai.example.com/v1/models"],
    ["anthropic", "https://ai.example.com/v1/models"],
    ["gemini", "https://ai.example.com/v1/models"],
  ] as const)("derives the %s model discovery endpoint", (protocol, modelDiscoveryUrl) => {
    expect(
      normalizeCustomProviderDraft(draft({ protocol, baseUrl: "https://ai.example.com/v1/" }))
        .modelDiscoveryUrl,
    ).toBe(modelDiscoveryUrl);
  });

  it("keeps the retired Responses option available only for legacy configuration loading", () => {
    expect(() => normalizeCustomProviderDraft(draft({ protocol: "openai-responses" }))).toThrow(
      "不支持的兼容接口",
    );
  });

  it("keeps the current key when editing without a replacement", () => {
    expect(normalizeCustomProviderDraft(draft({ apiKey: "" }), "account-1").apiKey).toBeNull();
    expect(() => normalizeCustomProviderDraft(draft({ apiKey: "" }))).toThrow("请输入 API Key");
  });
});
