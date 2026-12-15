import { Agent } from "@openai/agents";
import type { AgentGenerateRequest } from "@rawer/shared";
import { rawerInstructions } from "../prompts/rawer.ts";
import {
  calibrationTool,
  colorTool,
  cropTool,
  curvesTool,
  detailsTool,
  effectsTool,
  geometryTool,
  gradingTool,
  lensBlurTool,
  lightTool,
  maskAdjustmentTool,
  mixerTool,
  opticsTool,
  orientationTool,
  photoAnalysisTool,
  removalTool,
  smartMaskTool,
  type ToolContext,
} from "../tools/index.ts";

type RawerOptions = Pick<AgentGenerateRequest["request"], "model" | "teachingMode" | "locale">;

export const rawerTools = [
  photoAnalysisTool,
  cropTool,
  orientationTool,
  geometryTool,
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
  removalTool,
  maskAdjustmentTool,
  smartMaskTool,
];

/** 根据本轮模型选择和教学模式生成 Agent 配置。 */
function rawerConfig(request: RawerOptions) {
  return {
    model: request.model.modelId,
    instructions: rawerInstructions(request.teachingMode, request.locale),
  };
}

/** 创建负责分析和委派编辑任务的 Rawer 助手。 */
export function createRawer(request: RawerOptions) {
  return new Agent<ToolContext>({
    name: "rawer",
    ...rawerConfig(request),
    tools: [...rawerTools],
    modelSettings: {
      maxTokens: 2048,
    },
  });
}

/** 将本轮模型选择和教学模式应用到已有会话的 Agent，保留其会话身份。 */
export function updateRawer(agent: Agent<ToolContext>, request: RawerOptions): void {
  const config = rawerConfig(request);
  agent.model = config.model;
  agent.instructions = config.instructions;
}
