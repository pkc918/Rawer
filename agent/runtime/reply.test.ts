import { expect, it, vi } from "vite-plus/test";
import { streamReply } from "./reply.ts";

it("streams mock text without calling an API or requiring a model", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    const chunks: string[] = [];
    const pending = streamReply(
      {
        type: "send",
        requestId: "mock-one",
        conversationId: "mock-chat",
        photoId: "photo",
        prompt: "胶片感",
        model: null,
        teachingMode: false,
        attachments: [],
      },
      (text) => chunks.push(text),
    );
    const reply = await pending;
    expect(chunks.length).toBeGreaterThan(1);
    expect(reply.text).toBe(chunks.join(""));
    expect(reply.text).toContain("模拟回答");
    expect(reply.model.providerId).toBe("mock");
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
