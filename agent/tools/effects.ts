import { tool } from "@openai/agents";
import { effectsSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";

export const effectsTool = tool<typeof effectsSchema, ToolContext, boolean>({
  name: "set_effects",
  description:
    "设置照片「效果」面板，使用目标值而非增量。texture 纹理、clarity 清晰度、dehaze 去朦胧和 vignette 晕影为 -100 至 100；grain 颗粒强度、grainSize 颗粒大小、grainRoughness 颗粒粗糙度为 0 至 100。grain 为 0 时关闭颗粒但保留大小和粗糙度；仅修改大小或粗糙度不会自动启用颗粒。传 null 保留原值，至少修改一项。",
  parameters: effectsSchema,
  errorFunction: () => "Invalid effects parameters or tool execution failed",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.effects = { ...parameters.effects, ...changes };
    return true;
  },
});
