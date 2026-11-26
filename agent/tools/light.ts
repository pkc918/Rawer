import { tool } from "@openai/agents";
import type { LightParameters } from "@rawer/shared";
import { lightSchema } from "../schemas/tool.ts";

export type ToolContext = {
  parameters: { light: Partial<LightParameters> };
};

export const lightTool = tool<typeof lightSchema, ToolContext, boolean>({
  name: "set_light",
  description:
    "设置照片「亮」面板的参数。曝光范围为 -5 至 5 EV，对比度、高光、阴影、白色和黑色为 -100 至 100。填写绝对值，传 null 保留原值，至少修改一项。",
  parameters: lightSchema,
  /** 将参数或执行错误转换为固定提示，避免向模型暴露内部错误细节。 */
  errorFunction: () => "Invalid light parameters or tool execution failed",
  /** 将已校验的亮度变更合并到本轮上下文；缺少上下文时返回失败，不直接修改照片。 */
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.light = { ...parameters.light, ...changes };
    return true;
  },
});
