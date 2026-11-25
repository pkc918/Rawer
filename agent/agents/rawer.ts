import { Agent } from "@openai/agents";
import { rawerInstructions } from "../prompts/rawer.ts";
import type { AgentGenerateRequest } from "@rawer/shared";
import { lightTool, type ToolContext } from "../tools/index.ts";

type RawerOptions = Pick<AgentGenerateRequest["request"], "model" | "teachingMode">;

function rawerConfig(request: RawerOptions) {
  return {
    model: request.model.modelId,
    instructions: rawerInstructions(request.teachingMode),
  };
}

export function createRawer(request: RawerOptions) {
  return new Agent<ToolContext>({
    name: "rawer",
    ...rawerConfig(request),
    tools: [lightTool],
    modelSettings: {
      maxTokens: 2048,
    },
  });
}

/** Apply the next Send's controls to the existing conversation Agent. */
export function updateRawer(agent: Agent<ToolContext>, request: RawerOptions): void {
  const config = rawerConfig(request);
  agent.model = config.model;
  agent.instructions = config.instructions;
}
