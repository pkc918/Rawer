import { resolveFramingChanges } from "../runtime/framing.ts";
import { parseFramingCommands, type FramingCommand } from "../schemas/framing.ts";
import type { ToolContext } from "./context.ts";

export function queueFramingCommand(context: ToolContext, command: FramingCommand): string {
  if (!context.photo || context.sourceAspect === undefined)
    return "当前没有可用的照片预览，无法调整构图。";
  const commands = [...(context.framingCommands ?? []), command];
  const parsed = parseFramingCommands(commands);
  if (!parsed.success) return "裁剪、旋转和几何校正各最多调用一次，请合并同一步骤后重试。";
  let changes;
  try {
    changes = resolveFramingChanges(parsed.data, context.photo, context.sourceAspect);
  } catch {
    return "无法应用裁剪、旋转或几何参数，请检查比例、角度或参考线。";
  }
  context.framingCommands = parsed.data;
  if (changes.crop) context.parameters.crop = changes.crop;
  if (changes.geometry) context.parameters.geometry = changes.geometry;
  if (changes.resolveUpright) context.resolveUpright = true;
  else delete context.resolveUpright;
  return "已提交构图修改，等待真实预览后再继续调色。";
}
