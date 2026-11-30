import { Readable } from "node:stream";
import { RunContext } from "@openai/agents";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { streamReply } from "./streamReply.ts";
import { lightTool, type ToolContext } from "../tools/index.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";
import type { AgentGenerateRequest } from "@rawer/shared";

const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("./modelRunner.ts", () => ({ createModelRunner: () => ({ run }) }));
const request = (): AgentGenerateRequest["request"] => ({
  type: "send",
  requestId: crypto.randomUUID(),
  conversationId: crypto.randomUUID(),
  photoId: "photo",
  prompt: "warm film",
  model: { providerId: "test", accountId: "test", modelId: "test" },
  teachingMode: false,
  attachments: [],
  photo: agentPhoto(),
});
const result = (text: string) => ({
  finalOutput: text,
  completed: Promise.resolve(),
  toTextStream: () => Readable.from([text]),
});
beforeEach(() => {
  run.mockReset();
});

it("renders a collected patch and feeds its new image and actual parameters back before completing", async () => {
  const input = request();
  run
    .mockImplementationOnce(async (_agent, _input, options: { context: ToolContext }) => {
      await lightTool.invoke(new RunContext(options.context), '{"exposure":0.7}');
      return result("先调整曝光。");
    })
    .mockResolvedValueOnce(result("效果符合需求。"));
  const snapshot = agentPhoto();
  snapshot.parameters.light.exposure = 0.7;
  snapshot.image.dataBase64 = "/9j/AAAA/9k=";
  const preview = vi.fn(async () => snapshot);
  const chunks: string[] = [];
  const reply = await streamReply(
    input,
    { apiKey: "secret", baseURL: "https://example.test/v1" },
    (text) => chunks.push(text),
    preview,
  );
  expect(preview).toHaveBeenCalledExactlyOnceWith({ light: { exposure: 0.7 } });
  expect(run).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(run.mock.calls[1][1])).toContain(snapshot.image.dataBase64);
  expect(JSON.stringify(run.mock.calls[1][1])).toContain('\\"exposure\\":0.7');
  expect(run.mock.calls[0][2].session).toBe(run.mock.calls[1][2].session);
  expect(reply).toMatchObject({
    requestId: input.requestId,
    messageCount: 1,
    lightChanges: { exposure: 0.7 },
    text: "效果符合需求。",
  });
  expect(chunks).toContain("先调整曝光。");
  expect(chunks).toContain("效果符合需求。");
  expect(JSON.stringify(reply)).not.toContain("secret");
});
it("checks at most three new previews and disables tools for the final verdict", async () => {
  const choices: unknown[] = [];
  run.mockImplementation(async (agent, _input, options: { context: ToolContext }) => {
    choices.push(agent.modelSettings.toolChoice);
    if (agent.modelSettings.toolChoice !== "none")
      await lightTool.invoke(
        new RunContext(options.context),
        JSON.stringify({ exposure: choices.length * 0.2 }),
      );
    return result("done");
  });
  const preview = vi.fn(async () => agentPhoto());
  await streamReply(
    request(),
    { apiKey: "secret", baseURL: "https://example.test/v1" },
    () => {},
    preview,
  );
  expect(choices).toEqual(["auto", "auto", "auto", "none"]);
  expect(preview).toHaveBeenCalledTimes(3);
});
it("does not render when no edit is needed and does not finish after a failed preview", async () => {
  run.mockResolvedValueOnce(result("无需调整。"));
  const preview = vi.fn();
  await streamReply(
    request(),
    { apiKey: "secret", baseURL: "https://example.test/v1" },
    () => {},
    preview,
  );
  expect(preview).not.toHaveBeenCalled();
  run.mockImplementationOnce(async (_agent, _input, options: { context: ToolContext }) => {
    await lightTool.invoke(new RunContext(options.context), '{"exposure":1}');
    return result("draft");
  });
  preview.mockRejectedValueOnce(new Error("Preview unavailable"));
  await expect(
    streamReply(
      request(),
      { apiKey: "secret", baseURL: "https://example.test/v1" },
      () => {},
      preview,
    ),
  ).rejects.toThrow("Preview unavailable");
});
