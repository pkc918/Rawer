import { PassThrough } from "node:stream";
import { expect, it, vi } from "vite-plus/test";
import { serveStdio } from "./stdio.ts";
import { streamReply } from "../runtime/reply.ts";

vi.mock("../runtime/reply.ts", () => ({ streamReply: vi.fn() }));

it("forwards an incoming line to the agent and writes the response", async () => {
  const input = new PassThrough();
  const command = {
    type: "send",
    requestId: "one",
    conversationId: "chat",
    photoId: "photo",
    prompt: "hi",
    model: null,
    teachingMode: false,
    attachments: [],
  };
  const reply = {
    type: "completed" as const,
    requestId: "one",
    conversationId: "chat",
    messageCount: 1,
    text: "ok",
    model: { providerId: "mock", accountId: "mock", modelId: "模拟回答" },
  };
  vi.mocked(streamReply).mockResolvedValue(reply);
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    serveStdio(input);
    input.end(`${JSON.stringify(command)}\n`);
    await vi.waitFor(() => expect(write).toHaveBeenCalledWith(`${JSON.stringify(reply)}\n`));
    expect(streamReply).toHaveBeenCalledWith(command, expect.any(Function));
  } finally {
    write.mockRestore();
  }
});
