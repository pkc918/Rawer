import { Agent, type CallModelInputFilter } from "@openai/agents";
import { isAgentParameterChanges, type AgentParameterChanges } from "@rawer/shared";
import { adjustmentInstructions } from "../prompts/adjustments.ts";
import { photoInput } from "../runtime/input.ts";
import { collectParameterChanges } from "../runtime/parameters.ts";
import { delegationSchema } from "../schemas/delegation.ts";
import {
  calibrationTool,
  colorTool,
  curvesTool,
  detailsTool,
  effectsTool,
  gradingTool,
  lensBlurTool,
  lightTool,
  mixerTool,
  opticsTool,
  type ToolContext,
} from "../tools/index.ts";

const parentByDraft = new WeakMap<ToolContext, ToolContext>();

const addAdjustmentPreview: CallModelInputFilter = ({ context, modelData }) => {
  const photo = (context as ToolContext | undefined)?.photo;
  return photo
    ? { ...modelData, input: [...photoInput(photo, "这是当前照片效果。"), ...modelData.input] }
    : modelData;
};

export const adjustmentAgent = new Agent<ToolContext>({
  name: "adjustments",
  instructions: adjustmentInstructions,
  tools: [
    lightTool,
    colorTool,
    effectsTool,
    curvesTool,
    mixerTool,
    gradingTool,
    detailsTool,
    opticsTool,
    lensBlurTool,
    calibrationTool,
  ],
  modelSettings: { maxTokens: 2048 },
});

adjustmentAgent.on("agent_start", (runContext) => {
  // Structured agent-tool input gives the nested run its own RunContext.
  const parent = runContext.context;
  const parameters = structuredClone(parent.parameters);
  delete parameters.crop;
  delete parameters.geometry;
  const draft = { photo: parent.photo, parameters };
  parentByDraft.set(draft, parent);
  runContext.context = draft;
});

export const adjustmentAgentTool = adjustmentAgent.asTool({
  toolName: "adjust_photo",
  toolDescription:
    "委派照片调整，包括曝光、色彩、曲线、混色、颜色分级、效果、细节、光学、镜头模糊和校准。传入目标、明确指定的参数和需要保留的效果。",
  parameters: delegationSchema,
  inputBuilder: ({ params }) => params.input,
  runOptions: {
    maxTurns: 12,
    callModelInputFilter: addAdjustmentPreview,
  },
  customOutputExtractor(result) {
    const draft = result.runContext.context;
    const parent = parentByDraft.get(draft);
    const summary = result.finalOutput?.trim();
    if (!parent) return "未应用调整。";
    const changes = Object.fromEntries(
      Object.entries(collectParameterChanges(draft.parameters)).filter(([key, value]) => {
        const before = parent.parameters[key as keyof AgentParameterChanges];
        return JSON.stringify(before) !== JSON.stringify(value);
      }),
    );
    if (!isAgentParameterChanges(changes))
      return summary ? `未应用调整：${summary}` : "未应用调整。";
    Object.assign(parent.parameters, changes);
    return JSON.stringify({ changes, summary });
  },
});
