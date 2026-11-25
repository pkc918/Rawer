import { PassThrough } from "node:stream";
import { expect, it, vi } from "vite-plus/test";
import { serveStdio } from "./stdio.ts";

it("rejects requests without a model connection", async () => {
  const input = new PassThrough();
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    serveStdio(input);
    input.end(
      `${JSON.stringify({
        type: "generate",
        request: {
          type: "send",
          requestId: "missing-connection",
          conversationId: "chat",
          photoId: "photo",
          prompt: "hi",
          model: null,
          teachingMode: false,
          attachments: [],
        },
      })}\n`,
    );
    await vi.waitFor(() => expect(write).toHaveBeenCalled());
    expect(JSON.parse(String(write.mock.calls[0][0]))).toEqual({
      type: "error",
      requestId: "missing-connection",
      message: "Agent 执行失败",
    });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    write.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("streams an API reply through stdio", async () => {
  const model = { providerId: "openai", accountId: "account", modelId: "test-model" };
  const request = {
    type: "send",
    requestId: "api-request",
    conversationId: "api-chat",
    photoId: "photo",
    prompt: "这张照片偏暗，有什么建议？",
    model,
    teachingMode: false,
    attachments: [],
  };
  const stream = (choices: object[]) =>
    choices
      .map(
        (choice) =>
          `data: ${JSON.stringify({
            id: "response",
            object: "chat.completion.chunk",
            created: 1,
            model: model.modelId,
            choices: [{ index: 0, ...choice }],
          })}\n\n`,
      )
      .join("") + "data: [DONE]\n\n";
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
    new Response(
      stream([
        { delta: { role: "assistant", content: "建议" }, finish_reason: null },
        { delta: { content: "提亮。" }, finish_reason: null },
        { delta: {}, finish_reason: "stop" },
      ]),
      { headers: { "content-type": "text/event-stream" } },
    ),
  );
  vi.stubGlobal("fetch", fetch);
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const input = new PassThrough();
  try {
    serveStdio(input);
    input.end(
      `${JSON.stringify({
        type: "generate",
        request,
        connection: { apiKey: "test-only-key", baseURL: "https://example.test/v1" },
      })}\n`,
    );
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(3));
    const messages = write.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(messages).toMatchObject([
      { type: "delta", requestId: request.requestId, text: "建议" },
      { type: "delta", requestId: request.requestId, text: "提亮。" },
      {
        type: "completed",
        requestId: request.requestId,
        text: "建议提亮。",
        model,
      },
    ]);
    expect(JSON.stringify(messages)).not.toContain("test-only-key");
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    write.mockRestore();
    vi.unstubAllGlobals();
  }
});
