import { OpenAIProvider, Usage, type ModelRequest, type ModelResponse } from "@openai/agents";
import {
  defaultGeometry,
  type AgentGenerateRequest,
  type AgentParameterChanges,
  type AgentPreviewChanges,
  type Matrix,
} from "@rawer/shared";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";
import { streamReply } from "./streamReply.ts";

const connection = { apiKey: "mock-key", baseURL: "https://example.test/v1" };
const request = (): AgentGenerateRequest["request"] => ({
  type: "send",
  requestId: crypto.randomUUID(),
  conversationId: crypto.randomUUID(),
  photoId: "photo",
  prompt: "裁成 4:5 并拉直",
  model: { providerId: "test", accountId: "test", modelId: "selected-model" },
  teachingMode: false,
  attachments: [],
  photo: agentPhoto(),
});

type Output = Extract<
  ModelResponse["output"][number],
  { type: "function_call" } | { role: "assistant" }
>[];
const toolCall = (callId: string, name: string, args: string): Output[number] => ({
  type: "function_call",
  callId,
  name,
  arguments: args,
});
const message = (text: string): Output[number] => ({
  type: "message",
  role: "assistant",
  status: "completed",
  content: [{ type: "output_text", text }],
});

function mockModel(parentReplies: Output[], delegatedReplies: (Output | Error)[]) {
  const parentInputs: ModelRequest[] = [];
  const delegatedInputs: ModelRequest[] = [];
  const getModel = vi.spyOn(OpenAIProvider.prototype, "getModel").mockResolvedValue({
    async *getStreamedResponse(input) {
      parentInputs.push(input);
      const output = parentReplies.shift();
      if (!output) throw new Error("Unexpected parent model call");
      yield {
        type: "response_done",
        response: { id: crypto.randomUUID(), usage: new Usage(), output },
      };
    },
    async getResponse(input) {
      delegatedInputs.push(input);
      const output = delegatedReplies.shift();
      if (!output) throw new Error("Unexpected delegated model call");
      if (output instanceof Error) throw output;
      return { usage: new Usage(), output };
    },
  });
  return { parentInputs, delegatedInputs, getModel };
}

afterEach(() => vi.restoreAllMocks());

it("delegates crop and adjustment to the selected model with the newest rendered preview", async () => {
  const input = request();
  const photo = input.photo!;
  photo.sourceAspect = 2;
  photo.image.width = 7;
  photo.parameters.crop = { ...photo.parameters.crop, x: 0.25, width: 0.5 };
  const { parentInputs, delegatedInputs, getModel } = mockModel(
    [
      [toolCall("crop1", "crop_photo", '{"input":"裁成 4:5"}')],
      [message("检查裁剪效果。")],
      [toolCall("crop2", "crop_photo", '{"input":"再顺时针旋转 5 度"}')],
      [message("检查拉直效果。")],
      [toolCall("adjust", "adjust_photo", '{"input":"提亮并降低饱和度"}')],
      [message("检查调整效果。")],
      [message("已完成。")],
    ],
    [
      [toolCall("ratio", "set_crop", '{"aspect":0.8}')],
      [toolCall("angle", "set_crop", '{"angle":5}')],
      [toolCall("light", "set_light", '{"exposure":0.4}')],
      [toolCall("color", "set_color", '{"saturation":-10}')],
      [message("已提亮并降低饱和度。")],
    ],
  );
  const preview = vi.fn(async ({ crop, light, color }: AgentParameterChanges) => ({
    ...photo,
    image: { ...photo.image, dataBase64: crop?.angle ? "/9j/BBBB/9k=" : "/9j/AAAA/9k=" },
    parameters: {
      ...photo.parameters,
      crop: crop!,
      light: { ...photo.parameters.light, ...light },
      color: { ...photo.parameters.color, ...color },
    },
  }));
  const reply = await streamReply(input, connection, () => {}, preview);
  expect(parentInputs[0].tools.map(({ name }) => name).sort()).toEqual([
    "adjust_photo",
    "create_smart_mask",
    "crop_photo",
    "remove_photo_marks",
    "set_mask_adjustments",
  ]);
  expect(delegatedInputs.slice(0, 2).map(({ tools }) => tools.map(({ name }) => name))).toEqual([
    ["set_crop", "orient_photo", "set_geometry"],
    ["set_crop", "orient_photo", "set_geometry"],
  ]);
  const adjustmentTools = delegatedInputs[2].tools.map(({ name }) => name);
  expect(adjustmentTools).toHaveLength(10);
  expect(adjustmentTools).toContain("set_light");
  expect(adjustmentTools).not.toContain("set_crop");
  expect(JSON.stringify(delegatedInputs[0].input)).toContain(photo.image.dataBase64);
  expect(JSON.stringify(delegatedInputs[1].input)).toContain("/9j/AAAA/9k=");
  expect(JSON.stringify(delegatedInputs[1].input)).toContain("再顺时针旋转 5 度");
  expect(JSON.stringify(delegatedInputs[2].input)).toContain("/9j/BBBB/9k=");
  expect(getModel.mock.calls.every(([model]) => model === "selected-model")).toBe(true);
  expect(new Set(getModel.mock.contexts).size).toBe(1);
  expect(preview).toHaveBeenCalledTimes(3);
  const firstCrop = preview.mock.calls[0][0].crop!;
  expect((firstCrop.width * 2) / firstCrop.height).toBeCloseTo(0.8);
  expect(preview.mock.calls[2][0]).toEqual({
    crop: reply.cropChanges,
    light: { exposure: 0.4 },
    color: { saturation: -10 },
  });
  expect(reply.cropChanges).toMatchObject({ aspect: 0.8, angle: 5, locked: true });
  expect(reply.lightChanges).toEqual({ exposure: 0.4 });
  expect(reply.colorChanges).toEqual({ saturation: -10 });
  expect(reply.text).toBe("已完成。");
});

it("discards a specialist draft when its run fails after calling an adjustment tool", async () => {
  const { delegatedInputs } = mockModel(
    [[toolCall("adjust", "adjust_photo", '{"input":"提亮"}')], [message("本轮调整失败。")]],
    [[toolCall("light", "set_light", '{"exposure":0.4}')], new Error("Mock adjustment failure")],
  );
  const preview = vi.fn();
  const reply = await streamReply(request(), connection, () => {}, preview);
  expect(delegatedInputs).toHaveLength(2);
  expect(reply.lightChanges).toBeUndefined();
  expect(preview).not.toHaveBeenCalled();
});

it("discards all proposals if a framing tool returns invalid parameters", async () => {
  mockModel(
    [[toolCall("crop", "crop_photo", '{"input":"裁剪"}')], [message("请明确裁剪比例。")]],
    [
      [
        toolCall("valid", "orient_photo", '{"actions":["right"]}'),
        toolCall("invalid", "set_crop", '{"aspect":0}'),
      ],
    ],
  );
  const preview = vi.fn();
  const reply = await streamReply(request(), connection, () => {}, preview);
  expect(reply.cropChanges).toBeUndefined();
  expect(reply.geometryChanges).toBeUndefined();
  expect(preview).not.toHaveBeenCalled();
});

it("renders three framing tools as one preview and keeps resolved Upright for the next crop round", async () => {
  const input = request();
  const photo = input.photo!;
  photo.sourceAspect = 2;
  mockModel(
    [
      [toolCall("geometry", "crop_photo", '{"input":"向右旋转并自动校正，保留原始比例"}')],
      [message("检查几何效果。")],
      [toolCall("ratio", "crop_photo", '{"input":"再拉直 5 度"}')],
      [message("检查比例。")],
      [message("完成。")],
    ],
    [
      [
        toolCall("crop", "set_crop", '{"aspect":"original"}'),
        toolCall("upright", "set_geometry", '{"upright":"auto","constrainCrop":true}'),
        toolCall("right", "orient_photo", '{"actions":["right"]}'),
      ],
      [toolCall("straighten", "set_crop", '{"angle":5}')],
    ],
  );
  const correction: Matrix = [1, 0.1, 0, 0, 1, 0, 0, 0, 1];
  const preview = vi.fn(async (changes: AgentPreviewChanges) => ({
    ...photo,
    geometry: changes.geometry && { ...changes.geometry, correction },
    parameters: { ...photo.parameters, crop: changes.crop ?? photo.parameters.crop },
  }));
  const reply = await streamReply(input, connection, () => {}, preview);
  expect(preview).toHaveBeenCalledTimes(2);
  expect(preview.mock.calls[0][0]).toMatchObject({ resolveUpright: true, crop: { aspect: 0.5 } });
  expect(preview.mock.calls[1][0]).not.toHaveProperty("resolveUpright");
  expect(reply.geometryChanges).toEqual({
    ...defaultGeometry,
    upright: "auto",
    orientation: { turns: 1, flipX: false, flipY: false },
    correction,
    constrainCrop: true,
  });
  expect(reply.cropChanges).toMatchObject({ aspect: 0.5, angle: 5 });
});
