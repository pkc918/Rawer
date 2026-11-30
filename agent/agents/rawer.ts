import { Agent } from "@openai/agents";
import { rawerInstructions } from "../prompts/rawer.ts";
import type { AgentGenerateRequest } from "@rawer/shared";
import {
  lightTool,
  colorTool,
  effectsTool,
  curvesTool,
  mixerTool,
  calibrationTool,
  cropTool,
  lensBlurTool,
  opticsTool,
  detailsTool,
  gradingTool,
  type ToolContext,
} from "../tools/index.ts";

type RawerOptions = Pick<AgentGenerateRequest["request"], "model" | "teachingMode">;

/** 根据本轮模型选择和教学模式生成 Agent 配置。 */
function rawerConfig(request: RawerOptions) {
  return {
    model: request.model.modelId,
    instructions: rawerInstructions(request.teachingMode),
  };
}

/** 创建注册调色工具的 Rawer 助手，并设置本轮模型、提示词和输出长度。 */
export function createRawer(request: RawerOptions) {
  return new Agent<ToolContext>({
    name: "rawer",
    ...rawerConfig(request),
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
      cropTool,
    ],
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
