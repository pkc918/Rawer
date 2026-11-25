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
  errorFunction: () => "亮度工具参数无效或执行失败。",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.light = { ...parameters.light, ...changes };
    return true;
  },
});
