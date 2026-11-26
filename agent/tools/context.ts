import type { AgentParameterChanges, LightParameters } from "@rawer/shared";

export type ToolContext = {
  parameters: AgentParameterChanges & { light: Partial<LightParameters> };
};
