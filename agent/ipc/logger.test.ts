import { describe, expect, it, vi } from "vite-plus/test";
import { createAgentHandler } from "@agent/ipc/handler.ts";

// Exercise the real logger after protocol parsing, including attachment payloads.
describe("received parameter log", () => {
  it("prints received parameters to stderr without connection credentials", async () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const request = {
        type: "send",
        requestId: "log-one",
        conversationId: "log-chat",
        photoId: "photo",
        prompt: "暖色",
        model: null,
        teachingMode: true,
        attachments: [
          {
            id: "file",
            name: "notes.txt",
            mimeType: "text/plain",
            byteLength: 5,
            dataBase64: "aGVsbG8=",
          },
        ],
      };
      const response = await createAgentHandler()(
        JSON.stringify({
          type: "generate",
          request,
          connection: { apiKey: "never-log-this", baseURL: "https://example.com/v1" },
        }),
      );
      expect(response).toMatchObject({ type: "received", modelCalls: 0 });
      expect(output).toHaveBeenCalledExactlyOnceWith("[agent:received]", JSON.stringify(request));
      expect(JSON.stringify(output.mock.calls)).not.toContain("never-log-this");
    } finally {
      output.mockRestore();
    }
  });
});
