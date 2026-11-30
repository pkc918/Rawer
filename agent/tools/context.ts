import type { AgentParameterChanges, CropSettings, LightParameters } from "@rawer/shared";

export type ToolContext = {
  parameters: AgentParameterChanges & { light: Partial<LightParameters> };
  crop?: { base: CropSettings; sourceAspect: number };
};
