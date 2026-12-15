import type { AgentParameterChanges, AgentPhotoSnapshot, LightParameters } from "@rawer/shared";
import type { FramingCommand } from "../schemas/framing.ts";

export type ToolContext = {
  parameters: AgentParameterChanges & { light: Partial<LightParameters> };
  photo?: AgentPhotoSnapshot;
  sourceAspect?: number;
  framingCommands?: FramingCommand[];
  resolveUpright?: true;
};
