import { tool } from "@openai/agents";
import { cropSchema, resolveCropCommand } from "../schemas/crop.ts";
import type { ToolContext } from "./context.ts";

export const cropTool = tool<typeof cropSchema, ToolContext, boolean>({
  name: "set_crop",
  description:
    "设置当前照片的裁剪。rect 用完整图像（旋转后、裁剪前）的归一化坐标，x/y 为左上角，width/height 为尺寸，四项同时传入；单独传 rect 为自由裁剪。aspect 为目标像素宽高比（竖版 4:5 传 0.8），以现有或指定框为中心调整并锁定比例。angle 为绝对角度，-180 至 180 度，正值顺时针，自动收紧裁剪框以避免空白。reset: true 单独传入以清除裁剪和旋转。",
  parameters: cropSchema,
  errorFunction: () => "Invalid crop parameters or tool execution failed",
  execute(command, runContext) {
    const context = runContext?.context;
    if (!context?.crop) return false;
    const { base, sourceAspect } = context.crop;
    context.parameters.crop = resolveCropCommand(
      command,
      context.parameters.crop ?? base,
      sourceAspect,
    );
    return true;
  },
});
