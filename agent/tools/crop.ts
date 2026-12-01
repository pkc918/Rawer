import { tool } from "@openai/agents";
import { orientedAspect, straightenAngle, type CropSettings } from "@rawer/shared";
import { cropSchema, resolveCropCommand } from "../schemas/crop.ts";
import type { ToolContext } from "./context.ts";

export const cropTool = tool<typeof cropSchema, ToolContext, CropSettings>({
  name: "set_crop",
  description:
    "设置照片的裁剪构图和拉直。rect 使用裁剪前完整画面的归一化坐标；aspect 是像素宽高比数字、original（原始）或 free（自由）。locked 设置比例锁，swapAspect 交换比例。angle 是绝对角度 -180 至 180，正值顺时针；也可传 straighten 的 start/end 两点，使用当前预览归一化坐标。reset 清除裁剪和拉直。",
  parameters: cropSchema,
  errorFunction: () => "Invalid crop parameters or tool execution failed",
  execute({ straighten, ...command }, runContext) {
    const context = runContext?.context;
    if (!context?.photo || !context.crop) throw new Error("Crop preview unavailable");
    const photo = context.photo;
    const current = photo.parameters.crop;
    const aspect = orientedAspect(photo.geometry, context.crop.sourceAspect);
    if (straighten) {
      const frame = photo.renderedCrop ?? current;
      command.angle =
        current.angle +
        straightenAngle(straighten.start, straighten.end, (aspect * frame.width) / frame.height);
    }
    return resolveCropCommand(command, current, aspect);
  },
});
