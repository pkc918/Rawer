import { tool } from "@openai/agents";
import { orientationSchema } from "../schemas/framing.ts";
import type { ToolContext } from "./context.ts";
import { queueFramingCommand } from "./framing.ts";

export const orientationTool = tool<typeof orientationSchema, ToolContext, string>({
  name: "orient_photo",
  description:
    "设置整张照片的旋转和翻转。actions 按顺序执行 left/right（逆/顺时针 90°）或 flipX/flipY（水平/垂直翻转），保留当前裁剪选中的内容。",
  parameters: orientationSchema,
  isEnabled: ({ runContext }) => Boolean(runContext.context.photo),
  errorFunction: () => "Invalid orientation parameters",
  execute(command, run) {
    const context = run?.context;
    return context
      ? queueFramingCommand(context, { type: "orientation", command })
      : "当前没有可用的照片预览，无法调整构图。";
  },
});
