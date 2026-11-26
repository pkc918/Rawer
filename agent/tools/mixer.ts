import { tool } from "@openai/agents";
import { mergeMixerChanges } from "@rawer/shared";
import { mixerSchema } from "../schemas/tool.ts";
import type { ToolContext } from "./context.ts";

export const mixerTool = tool<typeof mixerSchema, ToolContext, boolean>({
  name: "set_mixer",
  description:
    "设置照片「混色器」面板，使用目标值而非增量。色域为 red 红色、orange 橙色、yellow 黄色、green 绿色、aqua 青色、blue 蓝色、purple 紫色、magenta 洋红色。每个色域可分别设置 hue 色相、saturation 饱和度、luminance 明亮度，均为 -100 至 100。只修改指定色域的指定轴，其他值保留。enabled 控制启用状态，false 停用但保留数值；修改 HSL 不会自动启用，若需要启用请明确传 true。将某色域的三个轴都设为 0 可重置该色域。传 null 保留原值，至少修改一个轴或启用状态。",
  parameters: mixerSchema,
  errorFunction: () => "Invalid mixer parameters or tool execution failed",
  execute(changes, context) {
    const parameters = context?.context?.parameters;
    if (!parameters) return false;
    parameters.mixer = mergeMixerChanges(parameters.mixer ?? {}, changes);
    return true;
  },
});
