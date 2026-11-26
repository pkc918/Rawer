import { tool } from "@openai/agents";
import { isOpticsChanges } from "@rawer/shared";
import { opticsSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";
export const opticsTool = tool<typeof opticsSchema, ToolContext, boolean>({
  name: "set_optics",
  description:
    "设置「光学」面板的目标值。enabled 总开关、removeAberration 移除色差、profileEnabled 配置校正、constrainCrop 约束裁剪为布尔值。distortionAmount 和 vignetteAmount 为 0 至 200；distortion 畸变、vignette 晕影、red 和 blue 色差为 -100 至 100；midpoint、purpleAmount、greenAmount 为 0 至 100；purpleHue 为 180 至 360、greenHue 为 30 至 180；purpleRange、greenRange 为 10 至 90。profileEnabled 为 true 时须同次传完整真实 profile（name、make、model、三项 distortion 系数、三项 vignette 系数、两项 aberration 系数），不编造系数。停用保留参数，不自动启用。null 保留原值，至少修改一项。",
  parameters: opticsSchema,
  errorFunction: () => "Invalid optics parameters or tool execution failed",
  execute(changes, context) {
    if (!isOpticsChanges(changes)) return false;
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.optics = structuredClone({ ...parameters.optics, ...changes });
    return true;
  },
});
