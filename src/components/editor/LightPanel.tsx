import type { PhotoAdjustments } from "@/features/projects/types";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";

const lightControls = [
  { key: "exposure", label: "曝光", min: -5, max: 5, step: 0.01, decimals: 2 },
  { key: "contrast", label: "对比度" },
  { key: "highlights", label: "高光" },
  { key: "shadows", label: "阴影" },
  { key: "whites", label: "白色" },
  { key: "blacks", label: "黑色" },
] as const;

export function LightPanel({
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
  return (
    <AdjustmentSection title="亮">
      {lightControls.map(({ key, ...control }) => (
        <AdjustmentSlider
          key={key}
          {...control}
          value={values[key] ?? 0}
          disabled={disabled || (!raw && key !== "exposure" && key !== "contrast")}
          onChange={(value) => onChange({ [key]: value })}
        />
      ))}
    </AdjustmentSection>
  );
}
