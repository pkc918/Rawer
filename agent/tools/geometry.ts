import { tool } from "@openai/agents";
import { geometrySchema } from "../schemas/geometry.ts";
import type { ToolContext } from "./context.ts";
import { queueFramingCommand } from "./framing.ts";

export const geometryTool = tool<typeof geometrySchema, ToolContext, string>({
  name: "set_geometry",
  description:
    "设置几何校正。可选择 upright 模式、设置手动透视、角度、长宽比、缩放、偏移或 constrainCrop。引导式使用预览上的 2 至 4 条归一化 guides，空数组清除参考线。reset 重置几何并保留整图朝向。",
  parameters: geometrySchema,
  isEnabled: ({ runContext }) => Boolean(runContext.context.photo),
  errorFunction: () => "Invalid geometry parameters",
  execute(command, run) {
    const context = run?.context;
    return context
      ? queueFramingCommand(context, { type: "geometry", command })
      : "当前没有可用的照片预览，无法调整构图。";
  },
});
