import { tool } from "@openai/agents";
import { cropSchema } from "../schemas/crop.ts";
import type { ToolContext } from "./context.ts";
import { queueFramingCommand } from "./framing.ts";

export const cropTool = tool<typeof cropSchema, ToolContext, string>({
  name: "set_crop",
  description:
    "设置照片的裁剪构图和拉直。rect 使用裁剪前完整画面的归一化坐标；aspect 是像素宽高比数字、original（原始）或 free（自由）。locked 设置比例锁，swapAspect 交换比例。angle 是绝对角度 -180 至 180，正值顺时针；也可传 straighten 的 start/end 两点，使用当前预览归一化坐标。reset 清除裁剪和拉直。",
  parameters: cropSchema,
  isEnabled: ({ runContext }) => Boolean(runContext.context.photo),
  errorFunction: () => "Invalid crop parameters",
  execute(command, run) {
    const context = run?.context;
    return context
      ? queueFramingCommand(context, { type: "crop", command })
      : "当前没有可用的照片预览，无法调整构图。";
  },
});
