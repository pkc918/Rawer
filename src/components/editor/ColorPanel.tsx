import { useId } from "react";
import type { PhotoAdjustments } from "@/features/projects/types";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const colorControls = [
  {
    key: "temperature",
    label: "相对色温",
    gradient: "linear-gradient(to right, #4263eb, #e8d44d)",
  },
  { key: "tint", label: "色调", gradient: "linear-gradient(to right, #49a85c, #b951bd)" },
  {
    key: "vibrance",
    label: "自然饱和度",
    gradient: "linear-gradient(to right, #a1a1aa, #77a9b2, #e2cb66, #d96a63)",
  },
  {
    key: "saturation",
    label: "饱和度",
    gradient: "linear-gradient(to right, #a1a1aa, #70a6b2, #e8cc55, #e35f58)",
  },
] as const;

export function ColorPanel({
  values,
  onChange,
  raw = false,
  disabled = false,
}: {
  values: PhotoAdjustments;
  onChange: (patch: Partial<PhotoAdjustments>) => void;
  raw?: boolean;
  disabled?: boolean;
}) {
  const whiteBalanceId = useId();
  const whiteBalance = values.temperature || values.tint ? "custom" : "as-shot";

  return (
    <AdjustmentSection title="颜色">
      <div className="mb-4 flex items-center gap-2">
        <label htmlFor={whiteBalanceId} className="shrink-0 text-[11px] text-foreground/85">
          白平衡
        </label>
        <Select
          value={whiteBalance}
          disabled={disabled || !raw}
          onValueChange={(value) => {
            if (value === "as-shot") {
              onChange({ temperature: 0, tint: 0 });
            }
          }}
        >
          <SelectTrigger
            id={whiteBalanceId}
            size="sm"
            className="h-7 min-w-0 flex-1 rounded-md border-0 bg-foreground/[0.04] px-2 text-[11px] shadow-none dark:bg-white/[0.06]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="as-shot">原照设置</SelectItem>
            <SelectItem value="custom" disabled={whiteBalance === "as-shot"}>
              自定义
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      {colorControls.map(({ key, ...control }) => (
        <AdjustmentSlider
          key={key}
          {...control}
          value={values[key] ?? 0}
          disabled={disabled || (!raw && key !== "saturation")}
          onChange={(value) => onChange({ [key]: value })}
        />
      ))}
    </AdjustmentSection>
  );
}
