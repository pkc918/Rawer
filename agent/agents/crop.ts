import { Agent, type CallModelInputFilter } from "@openai/agents";
import { isAgentPreviewChanges } from "@rawer/shared";
import { cropInstructions } from "../prompts/crop.ts";
import { resolveFramingChanges } from "../runtime/framing.ts";
import { photoInput } from "../runtime/input.ts";
import { delegationSchema } from "../schemas/delegation.ts";
import { parseFramingCommands } from "../schemas/framing.ts";
import { cropTool, geometryTool, orientationTool, type ToolContext } from "../tools/index.ts";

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
  tools: [cropTool, orientationTool, geometryTool],
  modelSettings: { maxTokens: 1024 },
  // Finish after one model turn; the extractor reads every tool result from that turn.
  toolUseBehavior: "stop_on_first_tool",
});

export const cropAgentTool = cropAgent.asTool({
  toolName: "crop_photo",
  toolDescription:
    "委派当前照片的裁剪构图、比例、拉直、整图旋转翻转或几何校正。传入具体目标、参考线和需要保留的内容。",
  parameters: delegationSchema,
  inputBuilder: ({ params }) => params.input,
  isEnabled: ({ runContext: { context } }) => Boolean(context.crop && !context.crop.applied),
  runOptions: {
    maxTurns: 1,
    callModelInputFilter: addCropPreview,
  },
  customOutputExtractor(result) {
    const context = result.runContext.context;
    if (!context.photo || !context.crop || context.crop.applied)
      return "请在渲染新预览后再委派裁剪。";
    const outputs = result.newItems.flatMap((item) =>
      item.type === "tool_call_output_item" ? [item.output] : [],
    );
    if (!outputs.length) {
      const reason = result.finalOutput?.trim() || "裁剪助手没有返回有效的裁剪结果。";
      return `未应用裁剪：${reason}`;
    }
    const parsed = parseFramingCommands(outputs);
    if (!parsed.success) return "未应用裁剪：工具参数无效或重复。";
    let changes;
    try {
      changes = resolveFramingChanges(parsed.data, context.photo, context.crop.sourceAspect);
    } catch {
      return "未应用裁剪：请检查比例、角度或参考线。";
    }
    if (!isAgentPreviewChanges(changes)) return "未应用裁剪：编辑参数无效。";
    const { crop, geometry, resolveUpright } = changes;
    if (crop) context.parameters.crop = crop;
    if (geometry) context.parameters.geometry = geometry;
    context.resolveUpright = resolveUpright;
    context.crop.applied = true;
    return JSON.stringify(changes);
  },
});
