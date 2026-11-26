import { tool } from "@openai/agents";
import { mergeGradingChanges } from "@rawer/shared";
import { gradingSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";

export const gradingTool = tool<typeof gradingSchema, ToolContext, boolean>({
  name: "set_grading",
  description:
    "设置「颜色分级」面板的目标值。shadows 阴影、midtones 中间调、highlights 高光、global 全局分别支持 hue 色相 0 至 359、saturation 饱和度 0 至 100、luminance 明亮度 -100 至 100。amount 总强度和 blending 混合为 0 至 100，balance 平衡为 -100 至 100。enabled 启用或停用但保留设置，修改数值不会自动启用。只修改指定范围和轴，null 保留原值，至少修改一项。",
  parameters: gradingSchema,
  errorFunction: () => "Invalid grading parameters or tool execution failed",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.grading = mergeGradingChanges(parameters.grading ?? {}, changes);
    return true;
  },
});
