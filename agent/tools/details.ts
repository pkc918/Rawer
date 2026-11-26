import { tool } from "@openai/agents";
import { detailsSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";
export const detailsTool = tool<typeof detailsSchema, ToolContext, boolean>({
  name: "set_details",
  description:
    "设置「细节」面板的目标值。enabled 总开关、sharpeningEnabled 锐化开关、noiseEnabled 降噪开关均为布尔值，停用保留数值。sharpening 锐化强度 0 至 150，radius 半径 0.5 至 3；detail 锐化细节、masking 蒙版、luminanceNoise 明亮度降噪、luminanceDetail 细节保留、luminanceContrast 对比度、colorNoise 颜色降噪、colorDetail 颜色细节、smoothness 平滑度均为 0 至 100。修改数值不会自动启用。null 保留原值，至少修改一项。",
  parameters: detailsSchema,
  errorFunction: () => "Invalid details parameters or tool execution failed",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.details = { ...parameters.details, ...changes };
    return true;
  },
});
