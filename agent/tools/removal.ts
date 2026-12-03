import { tool } from "@openai/agents";
import { removalSchema } from "../schemas/removal.ts";
import type { ToolContext } from "./context.ts";

export const removalTool = tool<typeof removalSchema, ToolContext, string>({
  name: "remove_photo_marks",
  description:
    "使用本地算法处理当前照片。dust 为 true 时自动检测并处理灰尘斑点。marked 为 true 时填补用户用笔刷标记的区域。只开启用户要求的操作，至少开启一项。工具不接受坐标，不提供生成式填补。等待下一张真实预览和处理数量再说明结果。",
  parameters: removalSchema,
  isEnabled: ({ runContext }) => Boolean(runContext.context.photo),
  errorFunction: () => "Invalid removal parameters or tool execution failed",
  execute({ dust, marked }, run) {
    const context = run?.context;
    if (!context?.photo) return "当前没有可用的照片。";
    const previous = context.parameters.removal;
    const addMarks = marked && !previous?.marked && Boolean(context.photo.removal?.markedCount);
    const addDust = dust && !previous?.dust;
    if (addDust || addMarks) {
      context.parameters.removal = {
        ...previous,
        ...(addDust ? { dust: true } : {}),
        ...(addMarks ? { marked: true } : {}),
      };
    }
    if (marked && !addMarks && !previous?.marked)
      return addDust ? "已请求检测污点。当前没有圈选区域。" : "当前没有圈选区域，请用户标记。";
    return addDust || addMarks ? "已请求本地移去，请等待真实预览。" : "本轮已请求这些操作。";
  },
});
