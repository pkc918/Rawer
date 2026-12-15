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

function mockModel(replies: (Output | Error)[]) {
  const inputs: ModelRequest[] = [];
  const getModel = vi.spyOn(OpenAIProvider.prototype, "getModel").mockResolvedValue({
    async *getStreamedResponse(input) {
      inputs.push(input);
      const output = replies.shift();
      if (!output) throw new Error("Unexpected model call");
      if (output instanceof Error) throw output;
      yield {
        type: "response_done",
        response: { id: crypto.randomUUID(), usage: new Usage(), output },
      };
    },
    async getResponse() {
      throw new Error("Unexpected non-stream model call");
    },
  });
  return { inputs, getModel };
}

afterEach(() => vi.restoreAllMocks());

it("runs crop and adjustment tools directly on the main agent with the newest rendered preview", async () => {
  const input = request();
  const photo = input.photo!;
  photo.sourceAspect = 2;
  photo.image.width = 7;
  photo.parameters.crop = { ...photo.parameters.crop, x: 0.25, width: 0.5 };
  const { inputs, getModel } = mockModel([
    [toolCall("crop1", "set_crop", '{"aspect":0.8}')],
    [message("检查裁剪效果。")],
    [toolCall("crop2", "set_crop", '{"angle":5}')],
    [message("检查拉直效果。")],
    [
      toolCall("light", "set_light", '{"exposure":0.4}'),
      toolCall("color", "set_color", '{"saturation":-10}'),
    ],
    [message("已提亮并降低饱和度。")],
    [message("已完成。")],
  ]);
  const preview = vi.fn(async ({ crop, light, color }: AgentParameterChanges) => ({
    ...photo,
    image: { ...photo.image, dataBase64: crop?.angle ? "/9j/BBBB/9k=" : "/9j/AAAA/9k=" },
    parameters: {
      ...photo.parameters,
      crop: crop ?? photo.parameters.crop,
      light: { ...photo.parameters.light, ...light },
      color: { ...photo.parameters.color, ...color },
    },
  }));
  const reply = await streamReply(input, connection, () => {}, preview);
  const toolNames = inputs[0].tools.map(({ name }) => name);
  expect(toolNames).toEqual(
    expect.arrayContaining([
      "set_crop",
      "orient_photo",
      "set_geometry",
      "set_light",
      "set_color",
      "set_effects",
      "set_curves",
      "set_mixer",
      "set_grading",
      "set_details",
      "set_optics",
      "set_lens_blur",
      "set_calibration",
      "remove_photo_marks",
      "set_mask_adjustments",
      "create_smart_mask",
    ]),
  );
  expect(toolNames).not.toContain("adjust_photo");
  expect(toolNames).not.toContain("crop_photo");
  expect(JSON.stringify(inputs[2].input)).toContain("/9j/AAAA/9k=");
  expect(JSON.stringify(inputs[4].input)).toContain("/9j/BBBB/9k=");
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

it("does not render when the main run fails after changing parameters", async () => {
  mockModel([
    [toolCall("light", "set_light", '{"exposure":0.4}')],
    new Error("Mock model failure"),
  ]);
  const preview = vi.fn();
  await expect(streamReply(request(), connection, () => {}, preview)).rejects.toThrow(
    "Mock model failure",
  );
  expect(preview).not.toHaveBeenCalled();
});

it("does not apply or render invalid framing parameters", async () => {
  mockModel([[toolCall("crop", "set_crop", '{"aspect":0}')], [message("请明确裁剪比例。")]]);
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
  mockModel([
    [
      toolCall("crop", "set_crop", '{"aspect":"original"}'),
      toolCall("upright", "set_geometry", '{"upright":"auto","constrainCrop":true}'),
      toolCall("right", "orient_photo", '{"actions":["right"]}'),
    ],
    [message("检查几何效果。")],
    [toolCall("straighten", "set_crop", '{"angle":5}')],
    [message("检查比例。")],
    [message("完成。")],
  ]);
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

it("defers non-framing edits until the framing preview has been rendered", async () => {
  const input = request();
  const photo = input.photo!;
  photo.sourceAspect = 2;
  const { inputs } = mockModel([
    [
      toolCall("crop", "set_crop", '{"aspect":0.8}'),
      toolCall("light", "set_light", '{"exposure":0.4}'),
    ],
    [message("检查裁剪效果。")],
    [toolCall("light", "set_light", '{"exposure":0.4}')],
    [message("已按新构图提亮。")],
    [message("完成。")],
  ]);
  const preview = vi.fn(async ({ crop, light }: AgentParameterChanges) => ({
    ...photo,
    parameters: {
      ...photo.parameters,
      crop: crop ?? photo.parameters.crop,
      light: { ...photo.parameters.light, ...light },
    },
  }));
  const reply = await streamReply(input, connection, () => {}, preview);
  expect(preview).toHaveBeenCalledTimes(2);
  expect(preview.mock.calls[0][0]).toMatchObject({ crop: { aspect: 0.8 } });
  expect(preview.mock.calls[0][0]).not.toHaveProperty("light");
  expect(JSON.stringify(inputs[2].input)).toContain("同一轮的非构图调整已延后");
  expect(preview.mock.calls[1][0]).toMatchObject({
    crop: { aspect: 0.8 },
    light: { exposure: 0.4 },
  });
  expect(reply.cropChanges).toMatchObject({ aspect: 0.8 });
  expect(reply.lightChanges).toEqual({ exposure: 0.4 });
});
