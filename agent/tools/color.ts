import { tool } from "@openai/agents";
import { mergeColorChanges } from "@rawer/shared";
import { colorSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";

export const colorTool = tool<typeof colorSchema, ToolContext, boolean>({
  name: "set_color",
  description:
    "设置照片「颜色」面板，使用目标值而非增量。普通图片使用 temperature 和 tint（-100 至 100）；RAW 使用 temperatureKelvin（2000 至 50000 K）和 tintAbsolute（-100 至 100），不可混用两组单位。vibrance 自然饱和度和 saturation 饱和度为 -100 至 100。resetWhiteBalance 为 true 时先恢复原照白平衡，再应用本次指定值。null 保留原值，至少修改一项。图片类型不明确时先向用户确认白平衡单位。",
  parameters: colorSchema,
  errorFunction: () => "Invalid color parameters or tool execution failed",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.color = mergeColorChanges(parameters.color ?? {}, changes);
    return true;
  },
});
