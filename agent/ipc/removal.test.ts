import type { AgentGenerateRequest, AgentResponse } from "@rawer/shared";
import { expect, it, vi } from "vite-plus/test";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";
import { dispatchLine } from "./dispatch.ts";

function modelStream(delta: object, finishReason: "tool_calls" | "stop") {
  const envelope = {
    id: "response",
    object: "chat.completion.chunk",
    created: 1,
    model: "test-model",
  };
  const chunk = (delta: object, finish_reason: string | null) =>
    `data: ${JSON.stringify({ ...envelope, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
  return new Response(
    `${chunk({ role: "assistant", ...delta }, null)}${chunk({}, finishReason)}data: [DONE]\n\n`,
    {
      headers: { "content-type": "text/event-stream" },
    },
  );
}

it.each(["success", "failure"] as const)(
  "handles a removal preview %s through Agent IPC",
  async (outcome) => {
    const photo = { ...agentPhoto(), removal: { markedCount: 2 } };
    const ids = {
      requestId: `removal-${outcome}`,
      conversationId: `chat-${outcome}`,
      photoId: "photo",
    };
    const command: AgentGenerateRequest = {
      type: "generate",
      request: {
        type: "send",
        ...ids,
        model: { providerId: "openai", accountId: "test", modelId: "test-model" },
        prompt: "清理污点和标记区域",
        teachingMode: false,
        attachments: [],
        photo,
      },
      connection: { apiKey: "test-only-key", baseURL: "https://example.test/v1" },
    };
    const preview = agentPhoto();
    preview.image.dataBase64 = "/9j/AAAA/9k=";
    preview.removal = { markedCount: 0, removedMarks: 2, removedDust: 0 };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(new Error("Unexpected model request"))
      .mockResolvedValueOnce(
        modelStream(
          {
            tool_calls: [
              {
                index: 0,
                id: "remove",
                type: "function",
                function: { name: "remove_photo_marks", arguments: '{"dust":true,"marked":true}' },
              },
            ],
          },
          "tool_calls",
        ),
      )
      .mockResolvedValueOnce(modelStream({ content: "检查移去效果。" }, "stop"))
      .mockResolvedValueOnce(modelStream({ content: "已处理两笔标记。" }, "stop"));
    const respond = vi.fn<(response: AgentResponse) => void>((event) => {
      if (event.type !== "preview") return;
      const response =
        outcome === "success" ? { snapshot: preview } : { error: "Preview unavailable" };
      void dispatchLine(
        JSON.stringify({ type: "preview_result", ...ids, previewId: event.previewId, ...response }),
        respond,
      );
    });

    vi.stubGlobal("fetch", fetch);
    try {
      await dispatchLine(JSON.stringify(command), respond);
      const messages = respond.mock.calls.map(([event]) => event);
      const changes = { dust: true, marked: true };
      expect(messages.filter(({ type }) => type === "preview")).toEqual([
        { type: "preview", ...ids, previewId: expect.any(String), changes: { removal: changes } },
      ]);
      expect(fetch.mock.calls[0][1]?.body).toContain("2 笔待移去标记");
      expect(JSON.stringify(messages)).not.toContain("test-only-key");

      if (outcome === "success") {
        expect(fetch).toHaveBeenCalledTimes(3);
        const review = fetch.mock.calls[2][1]?.body;
        expect(review).toContain(preview.image.dataBase64);
        expect(review).toContain("2 笔移去标记");
        expect(review).toContain("0 处污点");
        expect(messages.at(-1)).toMatchObject({
          type: "completed",
          requestId: ids.requestId,
          conversationId: ids.conversationId,
          text: "已处理两笔标记。",
          removalChanges: changes,
        });
      } else {
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(messages.some(({ type }) => type === "completed")).toBe(false);
        expect(messages.at(-1)).toEqual({
          type: "error",
          requestId: ids.requestId,
          message: "Agent execution failed",
        });
      }
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
