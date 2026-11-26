import { tool } from "@openai/agents";
import { lensBlurSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";
export const lensBlurTool = tool<typeof lensBlurSchema, ToolContext, boolean>({
  name: "set_lens_blur",
  description:
    "设置「镜头模糊」面板的目标值。enabled 和 invert 为布尔值；amount、centerX、centerY、focusNear、focusFar、transition、boost、threshold、catEye 为 0 至 100，angle、rotation 为 -180 至 180。focusNear 与 focusFar 须同次提供且近端小于远端。shape 为 circle、bubble、pentagon、ring 或 anamorphic；source 为 radial、linear 或 map，切换 map 须同次提供有效 depthMap：width/height 为 1 至 256 的整数，values 是宽×高个 0 至 1 灰度值。不得编造照片深度图。strokes 替换完整修正笔画（最多64笔，每笔mode为focus/blur，size为1至100，feather为0至100，points含1至256个x/y均为0至1的点）；空数组清除笔画。停用保留设置，不自动启用。null保留原值，至少修改一项。",
  parameters: lensBlurSchema,
  errorFunction: () => "Invalid lens blur parameters or tool execution failed",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.lensBlur = structuredClone({ ...parameters.lensBlur, ...changes });
    return true;
  },
});
