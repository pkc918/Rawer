import { Agent, type CallModelInputFilter } from "@openai/agents";
import { isCropSettings } from "@rawer/shared";
import { cropInstructions } from "../prompts/crop.ts";
import { photoInput } from "../runtime/input.ts";
import { delegationSchema } from "../schemas/delegation.ts";
import { cropTool } from "../tools/crop.ts";
import type { ToolContext } from "../tools/context.ts";

const addCropPreview: CallModelInputFilter = ({ context, modelData }) => {
  const run = context as ToolContext | undefined;
  if (!run?.photo || !run.crop || run.crop.applied) throw new Error("Crop preview unavailable");
  return {
    ...modelData,
    input: [...photoInput(run.photo, "这是当前裁剪效果。"), ...modelData.input],
  };
};

const cropAgent = new Agent<ToolContext>({
  name: "crop",
  instructions: cropInstructions,
  tools: [cropTool],
  modelSettings: { maxTokens: 1024 },
  toolUseBehavior: "stop_on_first_tool",
});

export const cropAgentTool = cropAgent.asTool({
  toolName: "crop_photo",
  toolDescription:
    "委派当前照片的裁剪、构图、旋转拉直或重置。传入具体目标，以及需要保留的主体和画面范围。",
  parameters: delegationSchema,
  inputBuilder: ({ params }) => params.input,
  isEnabled: ({ runContext: { context } }) => Boolean(context.crop && !context.crop.applied),
  runOptions: {
    maxTurns: 1,
    callModelInputFilter: addCropPreview,
  },
  customOutputExtractor(result) {
    const context = result.runContext.context;
    const crop = result.newItems.find((item) => item.type === "tool_call_output_item")?.output;
    if (!isCropSettings(crop)) {
      const reason = result.finalOutput?.trim() || "裁剪助手没有返回有效的裁剪结果。";
      return `未应用裁剪：${reason}`;
    }
    if (!context.crop || context.crop.applied) return "请在渲染新预览后再委派裁剪。";
    context.parameters.crop = crop;
    context.crop.applied = true;
    return JSON.stringify({ crop });
  },
});
