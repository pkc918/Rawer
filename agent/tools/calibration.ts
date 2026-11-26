import { tool } from "@openai/agents";
import { calibrationSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";
export const calibrationTool = tool<typeof calibrationSchema, ToolContext, boolean>({
  name: "set_calibration",
  description:
    "设置「校准」面板的目标值。shadowTint 阴影色调，redHue、greenHue、blueHue 红绿蓝原色色相，redSaturation、greenSaturation、blueSaturation 红绿蓝原色饱和度，均为 -100 至 100。enabled 启用或停用，停用保留数值，修改数值不会自动启用。只修改指定参数，0 为该参数的中性值，null 保留原值，至少修改一项。",
  parameters: calibrationSchema,
  errorFunction: () => "Invalid calibration parameters or tool execution failed",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.calibration = { ...parameters.calibration, ...changes };
    return true;
  },
});
