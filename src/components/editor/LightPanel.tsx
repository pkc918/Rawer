import { useUiText } from "@/i18n/uiText";
import type { LightParameters } from "@/features/editor/editor-parameters";
import type { LightChanges } from "@/features/editor/adjustment-commands";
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
  disabled = false,
}: {
  values: LightParameters;
  onChange: (patch: LightChanges) => void;
  disabled?: boolean;
}) {
  const translateUi = useUiText();
  return (
    <AdjustmentSection title={translateUi("亮")}>
      {lightControls.map(({ key, ...control }) => (
        <AdjustmentSlider
          key={key}
          {...control}
          value={values[key] ?? 0}
          disabled={disabled}
          onChange={(value) => onChange({ [key]: value })}
          onReset={() => onChange({ [key]: 0 })}
        />
      ))}
    </AdjustmentSection>
  );
}
