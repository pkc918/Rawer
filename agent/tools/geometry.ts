import { tool } from "@openai/agents";
import { geometrySchema } from "../schemas/geometry.ts";

export const geometryTool = tool({
  name: "set_geometry",
  description:
    "设置几何校正。可选择 upright 模式、设置手动透视、角度、长宽比、缩放、偏移或 constrainCrop。引导式使用预览上的 2 至 4 条归一化 guides，空数组清除参考线。reset 重置几何并保留整图朝向。",
  parameters: geometrySchema,
  errorFunction: () => "Invalid geometry parameters",
  execute(command) {
    return { type: "geometry" as const, command };
  },
});
