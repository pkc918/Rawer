import { PassThrough } from "node:stream";
import { expect, it, vi } from "vite-plus/test";
import { serveStdio } from "./stdio.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";

function adjustmentReply(message: object, finishReason: "tool_calls" | "stop") {
  return Response.json({
    id: "adjustment-response",
    object: "chat.completion",
    created: 1,
    model: "test-model",
    choices: [
      { index: 0, message: { role: "assistant", ...message }, finish_reason: finishReason },
    ],
  });
}

function adjustmentToolCall(name: string, args: object) {
  return adjustmentReply(
    {
      content: null,
      tool_calls: [
        {
          id: `adjust_${name}`,
          type: "function",
          function: { name, arguments: JSON.stringify(args) },
        },
      ],
    },
    "tool_calls",
  );
}

it("round-trips a rendered preview through IPC before the SDK makes its visual review call", async () => {
  const input = new PassThrough();
  const model = { providerId: "openai", accountId: "test", modelId: "test-model" };
  const chunks = (choices: object[]) =>
    new Response(
      choices
        .map(
          (choice) =>
            `data: ${JSON.stringify({ id: "response", object: "chat.completion.chunk", created: 1, model: model.modelId, choices: [{ index: 0, ...choice }] })}\n\n`,
        )
        .join("") + "data: [DONE]\n\n",
      { headers: { "content-type": "text/event-stream" } },
    );
  const text = (content: string) =>
    chunks([
      { delta: { role: "assistant", content }, finish_reason: null },
      { delta: {}, finish_reason: "stop" },
    ]);
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      chunks([
        {
          delta: {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: "light-visual",
                type: "function",
                function: { name: "adjust_photo", arguments: '{"input":"曝光设为 0.7"}' },
              },
            ],
          },
          finish_reason: null,
        },
        { delta: {}, finish_reason: "tool_calls" },
      ]),
    )
    .mockResolvedValueOnce(adjustmentToolCall("set_light", { exposure: 0.7 }))
    .mockResolvedValueOnce(adjustmentReply({ content: "曝光设为 0.7。" }, "stop"))
    .mockResolvedValueOnce(text("正在检查效果。"))
    .mockResolvedValueOnce(text("效果符合需求。"));
  vi.stubGlobal("fetch", fetch);
  const messages: Record<string, unknown>[] = [];
  const write = vi.spyOn(process.stdout, "write").mockImplementation((line) => {
    const value = JSON.parse(String(line));
    messages.push(value);
    if (value.type === "preview") {
      expect(value.changes).toEqual({ light: { exposure: 0.7 } });
      const snapshot = agentPhoto();
      snapshot.parameters.light.exposure = 0.7;
      snapshot.image.dataBase64 = "/9j/AAAA/9k=";
      input.write(
        `${JSON.stringify({ type: "preview_result", requestId: value.requestId, conversationId: value.conversationId, photoId: value.photoId, previewId: value.previewId, snapshot })}\n`,
      );
    }
    return true;
  });
  try {
    serveStdio(input);
    input.write(
      `${JSON.stringify({ type: "generate", request: { type: "send", requestId: "visual-stdio", conversationId: "visual-chat", photoId: "photo", prompt: "调成暖色胶片风格", model, teachingMode: false, attachments: [], photo: agentPhoto() }, connection: { apiKey: "test-only-key", baseURL: "https://example.test/v1" } })}\n`,
    );
    await vi.waitFor(() => expect(messages.some((m) => m.type === "completed")).toBe(true));
    expect(fetch).toHaveBeenCalledTimes(5);
    const body = fetch.mock.calls[4][1]?.body;
    expect(typeof body).toBe("string");
    expect(body).toContain("/9j/AAAA/9k=");
    expect(body).toContain('\\"exposure\\":0.7');
    expect(messages.at(-1)).toMatchObject({
      type: "completed",
      text: "效果符合需求。",
      lightChanges: { exposure: 0.7 },
      messageCount: 1,
    });
    expect(JSON.stringify(messages)).not.toContain("test-only-key");
  } finally {
    input.end();
    write.mockRestore();
    vi.unstubAllGlobals();
  }
});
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

// 验证模拟模型调用调色工具后，IPC 返回参数变更且不泄露凭据。
it.each([
  {
    toolName: "set_calibration",
    args: { shadowTint: 0, redSaturation: -20, blueSaturation: 10 },
    field: "calibrationChanges",
  },
  {
    toolName: "set_lens_blur",
    args: { amount: 40, shape: "pentagon", focusNear: 10, focusFar: 60 },
    field: "lensBlurChanges",
  },
  {
    toolName: "set_optics",
    args: { distortion: -10, removeAberration: true, profileEnabled: false },
    field: "opticsChanges",
  },
  {
    toolName: "set_details",
    args: { sharpening: 35, radius: 1.5, noiseEnabled: false, masking: 0 },
    field: "detailChanges",
  },
  {
    toolName: "set_grading",
    args: { enabled: false, shadows: { saturation: 0 }, balance: -20 },
    field: "gradingChanges",
  },
  { toolName: "set_light", args: { exposure: 0.3 }, field: "lightChanges" },
  {
    toolName: "set_mixer",
    args: { enabled: false, red: { saturation: -30 }, aqua: { hue: 10, luminance: 20 } },
    field: "mixerChanges",
  },
  {
    toolName: "set_curves",
    args: {
      rgb: [
        { x: 0, y: 10 },
        { x: 255, y: 245 },
      ],
      parametric: { lights: 25, splits: [32, 128, 224] },
      refineSaturation: 50,
    },
    field: "curveChanges",
  },
  {
    toolName: "set_effects",
    args: { texture: 15, grain: 0, grainSize: 40 },
    field: "effectsChanges",
  },
  {
    toolName: "set_color",
    args: { temperatureKelvin: 5300, tintAbsolute: -10, saturation: 0 },
    field: "colorChanges",
  },
])("streams an API reply and returns the $toolName result", async ({ toolName, args, field }) => {
  const model = { providerId: "openai", accountId: "account", modelId: "test-model" };
  const request = {
    type: "send",
    requestId: `api-request-${toolName}`,
    conversationId: `api-chat-${toolName}`,
    photoId: "photo",
    prompt: "设置指定调色参数",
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
    // 首次调用返回工具请求。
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
                    id: `call_${toolName}`,
                    type: "function",
                    function: {
                      name: "adjust_photo",
                      arguments: JSON.stringify({ input: `设置 ${toolName} 的指定参数` }),
                    },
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
    .mockResolvedValueOnce(adjustmentToolCall(toolName, args))
    .mockResolvedValueOnce(adjustmentReply({ content: "调整已准备。" }, "stop"))
    // 主助手收到子任务结果后完成用户回复。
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
        [field]: args,
      },
    ]);
    expect(JSON.stringify(messages)).not.toContain("test-only-key");
    expect(messages[2][field]).toEqual(args);
    expect(fetch).toHaveBeenCalledTimes(4);
  } finally {
    write.mockRestore();
    vi.unstubAllGlobals();
  }
});
