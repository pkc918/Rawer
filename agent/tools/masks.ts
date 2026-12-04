import { tool } from "@openai/agents";
import type { AgentMaskChange, MaskAdjustments } from "@rawer/shared";
import { maskAdjustmentSchema, smartMaskSchema } from "../schemas/masks.ts";
import type { ToolContext } from "./context.ts";

function presentAdjustments(values: Record<keyof MaskAdjustments, number | null>) {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null));
}

function queue(context: ToolContext, change: AgentMaskChange) {
  const changes = [...(context.parameters.maskOperations ?? [])];
  const index = changes.findIndex((current) =>
    "id" in change
      ? "id" in current && current.id === change.id
      : "kind" in current && current.kind === change.kind,
  );
  if (index === -1) changes.push(change);
  else {
    changes[index] = {
      ...change,
      adjustments: { ...changes[index].adjustments, ...change.adjustments },
    };
  }
  context.parameters.maskOperations = changes;
  return "已请求蒙版编辑，请等待真实预览和选区结果。";
}

const controls =
  "填写绝对值，曝光为 EV，范围 -5 至 5，阴影、高光和饱和度范围 -100 至 100。传 null 保留原值。";

export const maskAdjustmentTool = tool<typeof maskAdjustmentSchema, ToolContext, string>({
  name: "set_mask_adjustments",
  description: `按当前照片预览提供的蒙版 ID 调整局部参数。${controls} 至少设置一项。`,
  parameters: maskAdjustmentSchema,
  isEnabled: ({ runContext }) => Boolean(runContext.context.photo),
  errorFunction: () => "蒙版调整参数无效。",
  execute({ id, adjustments }, run) {
    const context = run?.context;
    if (!context?.photo) return "当前没有可用的照片。";
    const mask = context.photo.masks?.items.find((item) => item.id === id);
    if (!mask) return "当前照片中没有该 ID 的蒙版，请从当前蒙版列表选择。";
    const patch = presentAdjustments(adjustments);
    if (!Object.keys(patch).length) return "至少指定一项蒙版参数。";
    const created = context.photo.masks?.creation?.find(
      (result) => result.status === "created" && result.id === id,
    );
    return queue(
      context,
      created ? { kind: created.kind, adjustments: patch } : { id, adjustments: patch },
    );
  },
});

export const smartMaskTool = tool<typeof smartMaskSchema, ToolContext, string>({
  name: "create_smart_mask",
  description: `使用本地分割创建天空、主体或背景蒙版，可同时设置局部参数。${controls} 全部传 null 可只创建选区。`,
  parameters: smartMaskSchema,
  isEnabled: ({ runContext }) => Boolean(runContext.context.photo),
  errorFunction: () => "智能蒙版参数无效。",
  execute({ kind, adjustments }, run) {
    const context = run?.context;
    if (!context?.photo) return "当前没有可用的照片。";
    const previous = context.photo.masks?.creation?.find((result) => result.kind === kind);
    if (previous && previous.status !== "created")
      return "本轮未能创建该选区，请根据预览中的原因说明结果。";
    return queue(context, { kind, adjustments: presentAdjustments(adjustments) });
  },
});
