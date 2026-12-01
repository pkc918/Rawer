import { tool } from "@openai/agents";
import { orientationSchema } from "../schemas/framing.ts";

export const orientationTool = tool({
  name: "orient_photo",
  description:
    "设置整张照片的旋转和翻转。actions 按顺序执行 left/right（逆/顺时针 90°）或 flipX/flipY（水平/垂直翻转），保留当前裁剪选中的内容。",
  parameters: orientationSchema,
  errorFunction: () => "Invalid orientation parameters",
  execute(command) {
    return { type: "orientation" as const, command };
  },
});
