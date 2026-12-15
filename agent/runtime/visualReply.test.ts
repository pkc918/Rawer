import { Readable } from "node:stream";
import { RunContext } from "@openai/agents";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { streamReply } from "./streamReply.ts";
import { lightTool, type ToolContext } from "../tools/index.ts";
import { removalTool } from "../tools/removal.ts";
import { maskAdjustmentTool, smartMaskTool } from "../tools/masks.ts";
import { photoAnalysisTool } from "../tools/analysis.ts";
import { agentPhoto, agentPhotoAnalysis } from "../../tests/fixtures/agentPhoto.ts";
import {
  defaultMaskAdjustments,
  type AgentGenerateRequest,
  type AgentMaskSummary,
} from "@rawer/shared";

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

it("uses the request language on each turn of the same conversation", async () => {
  const first = { ...request(), locale: "en" as const };
  const second = { ...first, requestId: crypto.randomUUID(), locale: "ja" as const };
  const connection = { apiKey: "test", baseURL: "https://example.test/v1" };
  run
    .mockImplementationOnce(async (agent) => {
      expect(agent.instructions).toContain("English");
      return result("First reply");
    })
    .mockImplementationOnce(async (agent) => {
      expect(agent.instructions).toContain("日本語");
      return result("次の返信");
    });
  expect((await streamReply(first, connection, () => {})).messageCount).toBe(1);
  expect((await streamReply(second, connection, () => {})).messageCount).toBe(2);
});

it("stages precise local mask commands, describes selection failures, and refines a generated mask by ID", async () => {
  const input = request();
  input.prompt = "调亮画笔蒙版，再压暗天空和背景";
  const existing: AgentMaskSummary = {
    id: "manual",
    name: "画笔蒙版",
    source: "brush",
    enabled: true,
    inverted: false,
    adjustments: defaultMaskAdjustments,
  };
  input.photo!.masks = { items: [existing] };
  const defaults = { exposure: null, shadows: null, highlights: null, saturation: null };
  const setMask = (context: RunContext<ToolContext>, id: string, exposure: number) =>
    maskAdjustmentTool.invoke(
      context,
      JSON.stringify({ id, adjustments: { ...defaults, exposure } }),
    );
  const create = (context: RunContext<ToolContext>, kind: string) =>
    smartMaskTool.invoke(
      context,
      JSON.stringify({ kind, adjustments: { ...defaults, exposure: -0.4 } }),
    );
  run
    .mockImplementationOnce(async (agent, _input, { context }: { context: ToolContext }) => {
      expect(agent.tools).toEqual(expect.arrayContaining([maskAdjustmentTool, smartMaskTool]));
      const toolContext = new RunContext(context);
      await expect(setMask(toolContext, "unknown", 0.5)).resolves.toContain("没有该 ID");
      await expect(setMask(toolContext, "manual", 6)).resolves.toBe("蒙版调整参数无效。");
      expect(context.parameters.maskOperations).toBeUndefined();
      await setMask(toolContext, "manual", 0.5);
      await create(toolContext, "sky");
      await create(toolContext, "background");
      return result("先进行局部调整。");
    })
    .mockImplementationOnce(async (_agent, modelInput, { context }: { context: ToolContext }) => {
      const toolContext = new RunContext(context);
      expect(JSON.stringify(modelInput)).toContain("未检测到目标区域");
      await expect(create(toolContext, "background")).resolves.toContain("本轮未能创建");
      await setMask(toolContext, "new-sky", -0.7);
      return result("再压暗一些天空。");
    })
    .mockResolvedValueOnce(result("已调亮画笔区域并压暗天空，未检测到背景选区。"));
  const snapshot = agentPhoto();
  snapshot.masks = {
    items: [existing, { ...existing, name: "天空", id: "new-sky", source: "sky" }],
    creation: [
      { kind: "sky", status: "created", id: "new-sky" },
      { kind: "background", status: "notFound" },
    ],
  };
  const preview = vi.fn(async () => snapshot);
  const reply = await streamReply(
    input,
    { apiKey: "secret", baseURL: "https://example.test/v1" },
    () => {},
    preview,
  );
  const commands = (exposure: number) => [
    { id: "manual", adjustments: { exposure: 0.5 } },
    { kind: "sky", adjustments: { exposure } },
    { kind: "background", adjustments: { exposure: -0.4 } },
  ];
  expect(preview).toHaveBeenCalledTimes(2);
  expect(preview).toHaveBeenNthCalledWith(1, { maskOperations: commands(-0.4) });
  expect(preview).toHaveBeenNthCalledWith(2, { maskOperations: commands(-0.7) });
  expect(reply.maskChanges).toEqual(commands(-0.7));
});

it("requests local removal through the preview loop and reports only the matching completed operations", async () => {
  const input = request();
  input.prompt = "清理灰尘和标记区域";
  input.photo!.removal = { markedCount: 2 };
  const invoke = (context: ToolContext, dust: boolean, marked: boolean) =>
    removalTool.invoke(new RunContext(context), JSON.stringify({ dust, marked }));
  run
    .mockImplementationOnce(async (agent, _input, options: { context: ToolContext }) => {
      expect(agent.tools).toContain(removalTool);
      await invoke(options.context, true, true);
      await invoke(options.context, true, true);
      return result("先处理污点和标记。");
    })
    .mockImplementationOnce(async (_agent, _input, options: { context: ToolContext }) => {
      await invoke(options.context, true, true);
      return result("处理了两笔标记，没有找到污点。");
    });
  const snapshot = agentPhoto();
  snapshot.removal = { markedCount: 0, removedMarks: 2, removedDust: 0 };
  const preview = vi.fn(async () => snapshot);
  const reply = await streamReply(
    input,
    { apiKey: "secret", baseURL: "https://example.test/v1" },
    () => {},
    preview,
  );
  expect(preview).toHaveBeenCalledExactlyOnceWith({ removal: { dust: true, marked: true } });
  expect(JSON.stringify(run.mock.calls[0][1])).toContain("2 笔待移去标记");
  expect(JSON.stringify(run.mock.calls[1][1])).toContain("0 处污点");
  expect(reply.removalChanges).toEqual({ dust: true, marked: true });
});

it("does not schedule removal for a missing mark or invalid tool arguments", async () => {
  run.mockImplementationOnce(async (_agent, _input, options: { context: ToolContext }) => {
    const context = new RunContext(options.context);
    expect(await removalTool.invoke(context, '{"marked":true,"dust":false}')).toContain(
      "没有圈选区域",
    );
    expect(await removalTool.invoke(context, '{"marked":false,"dust":false}')).toBe(
      "Invalid removal parameters or tool execution failed",
    );
    expect(await removalTool.invoke(context, '{"marked":true,"dust":true,"points":[]}')).toBe(
      "Invalid removal parameters or tool execution failed",
    );
    return result("请先标记区域。");
  });
  const preview = vi.fn();
  const reply = await streamReply(
    request(),
    { apiKey: "secret", baseURL: "https://example.test/v1" },
    () => {},
    preview,
  );
  expect(preview).not.toHaveBeenCalled();
  expect(reply.removalChanges).toBeUndefined();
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
it("refreshes analyze_photo input after each rendered preview", async () => {
  const input = request();
  const initial = input.photo!.analysis;
  const previewed = agentPhoto();
  previewed.parameters.light.exposure = 0.7;
  previewed.analysis = {
    ...agentPhotoAnalysis(),
    histogram: { ...previewed.analysis!.histogram, mean: 62 },
  };
  run
    .mockImplementationOnce(async (agent, _input, options: { context: ToolContext }) => {
      expect(agent.tools).toContain(photoAnalysisTool);
      const toolContext = new RunContext(options.context);
      await expect(photoAnalysisTool.invoke(toolContext, "{}")).resolves.toBe(
        JSON.stringify(initial),
      );
      await lightTool.invoke(toolContext, '{"exposure":0.7}');
      return result("先检查并调整曝光。");
    })
    .mockImplementationOnce(async (_agent, _input, options: { context: ToolContext }) => {
      const toolContext = new RunContext(options.context);
      await expect(photoAnalysisTool.invoke(toolContext, "{}")).resolves.toBe(
        JSON.stringify(previewed.analysis),
      );
      return result("调整后的分析符合预期。");
    });
  const preview = vi.fn(async () => previewed);
  const reply = await streamReply(
    input,
    { apiKey: "secret", baseURL: "https://example.test/v1" },
    () => {},
    preview,
  );
  expect(preview).toHaveBeenCalledExactlyOnceWith({ light: { exposure: 0.7 } });
  expect(reply.lightChanges).toEqual({ exposure: 0.7 });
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
