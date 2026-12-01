import type { AgentParameterChanges, AgentPhotoSnapshot, LightParameters } from "@rawer/shared";

export type ToolContext = {
  parameters: AgentParameterChanges & { light: Partial<LightParameters> };
  photo?: AgentPhotoSnapshot;
  crop?: { sourceAspect: number; applied: boolean };
  resolveUpright?: true;
};
