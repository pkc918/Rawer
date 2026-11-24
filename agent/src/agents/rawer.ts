import { Agent } from "@openai/agents";
import { rawerInstructions } from "@agent/prompts/rawer.ts";
import type { AgentSendRequest } from "@shared/agent-protocol.ts";

type RawerOptions = Pick<AgentSendRequest, "model" | "teachingMode">;

function rawerConfig(request: RawerOptions) {
  return {
    model: request.model?.modelId ?? Agent.DEFAULT_MODEL_PLACEHOLDER,
    instructions: rawerInstructions(request.teachingMode),
  };
}

export function createRawer(request: RawerOptions) {
  return new Agent({
    name: "rawer",
    ...rawerConfig(request),
    modelSettings: {
      maxTokens: 2048,
    },
  });
}

/** Apply the next Send's controls to the existing conversation Agent. */
export function updateRawer(agent: Agent, request: RawerOptions): void {
  const config = rawerConfig(request);
  agent.model = config.model;
  agent.instructions = config.instructions;
}
