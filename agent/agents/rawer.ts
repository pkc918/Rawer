import { Agent } from "@openai/agents";
import type { AgentGenerateRequest } from "@rawer/shared";
import { rawerInstructions } from "../prompts/rawer.ts";
import type { ToolContext } from "../tools/context.ts";
import { removalTool } from "../tools/removal.ts";
import { maskAdjustmentTool, smartMaskTool } from "../tools/masks.ts";
import { adjustmentAgentTool } from "./adjustments.ts";
import { cropAgentTool } from "./crop.ts";

type RawerOptions = Pick<AgentGenerateRequest["request"], "model" | "teachingMode" | "locale">;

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
    tools: [adjustmentAgentTool, cropAgentTool, removalTool, maskAdjustmentTool, smartMaskTool],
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
