import { PassThrough } from "node:stream";
import { expect, it, vi } from "vite-plus/test";
import { serveStdio } from "./stdio.ts";
// 验证缺少模型连接的请求返回统一错误，并且不会发起模型调用。
it("rejects requests without a model connection", async () => {
  const input = new PassThrough();
  // 拦截标准输出并模拟写入成功，供断言检查 IPC 响应。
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
    // 等待异步请求分发写出错误响应。
    await vi.waitFor(() => expect(write).toHaveBeenCalled());
    expect(JSON.parse(String(write.mock.calls[0][0]))).toEqual({
      type: "error",
      requestId: "missing-connection",
      message: "Invalid agent request",
    });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    write.mockRestore();
    vi.unstubAllGlobals();
  }
});

// 验证模拟模型调用亮度工具后，IPC 按顺序输出文本增量和参数变更，且不泄露凭据。
it("streams an API reply and returns the set_light result", async () => {
  const model = { providerId: "openai", accountId: "account", modelId: "test-model" };
  const request = {
    type: "send",
    requestId: "api-request",
    conversationId: "api-chat",
    photoId: "photo",
    prompt: "把曝光设为 +0.30 EV",
    model,
    teachingMode: false,
    attachments: [],
  };
  /** 将模拟的模型响应片段编码为以 [DONE] 结束的 SSE 数据。 */
  const stream = (choices: object[]) =>
    choices
      .map(
        // 将单个响应片段封装为 Chat Completions 流式事件。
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
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    // 首次调用返回 set_light 工具请求，模拟模型决定调整曝光。
    .mockImplementationOnce(
      async () =>
        new Response(
          stream([
            {
              delta: {
                role: "assistant",
                tool_calls: [
                  {
                    index: 0,
                    id: "call_light",
                    type: "function",
                    function: { name: "set_light", arguments: '{"exposure":0.3}' },
                  },
                ],
              },
              finish_reason: null,
            },
            { delta: {}, finish_reason: "tool_calls" },
          ]),
          { headers: { "content-type": "text/event-stream" } },
        ),
    )
    // 第二次调用返回工具执行后的文本确认，模拟模型完成回复。
    .mockImplementationOnce(
      async () =>
        new Response(
          stream([
            { delta: { role: "assistant", content: "已设置" }, finish_reason: null },
            { delta: { content: "曝光。" }, finish_reason: null },
            { delta: {}, finish_reason: "stop" },
          ]),
          { headers: { "content-type": "text/event-stream" } },
        ),
    );
  vi.stubGlobal("fetch", fetch);
  // 拦截标准输出并模拟写入成功，保留完整的响应序列供断言检查。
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
    // 等待两个文本增量和一个完成响应全部写出。
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(3));
    // 将捕获的逐行 JSON 还原为响应对象。
    const messages = write.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(messages).toMatchObject([
      { type: "delta", requestId: request.requestId, text: "已设置" },
      { type: "delta", requestId: request.requestId, text: "曝光。" },
      {
        type: "completed",
        requestId: request.requestId,
        text: "已设置曝光。",
        model,
        lightChanges: { exposure: 0.3 },
      },
    ]);
    expect(JSON.stringify(messages)).not.toContain("test-only-key");
    expect(messages[2].lightChanges).toEqual({ exposure: 0.3 });
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    write.mockRestore();
    vi.unstubAllGlobals();
  }
});
