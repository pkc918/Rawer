import { tool } from "@openai/agents";
import { isCurveChanges, mergeCurveChanges } from "@rawer/shared";
import { curvesSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";

export const curvesTool = tool<typeof curvesSchema, ToolContext, boolean>({
  name: "set_curves",
  description:
    "设置照片「曲线」面板，使用目标值而非增量。rgb、red、green、blue 分别替换该通道的完整点曲线；每条曲线包含 2 至 32 个 {x,y} 控制点，坐标均为 0 至 255 的整数，x 必须严格递增，y 可递增或递减。传 [{x:0,y:0},{x:255,y:255}] 恢复指定通道的线性曲线。parametric 支持分别设置 shadows 阴影、darks 暗调、lights 亮调、highlights 高光（-100 至 100），splits 为三个严格递增的 1 至 254 整数区域分界。refineSaturation 精细饱和度为 0 至 100。仅修改指定通道和区域，传 null 保留原值，至少修改一项。",
  parameters: curvesSchema,
  errorFunction: () => "Invalid curve parameters or tool execution failed",
  execute(changes, context) {
    // The shared guard also narrows the validated split array to a three-item tuple.
    if (!isCurveChanges(changes)) return false;
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.curves = mergeCurveChanges(parameters.curves ?? {}, changes);
    return true;
  },
});
