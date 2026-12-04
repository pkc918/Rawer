import { useUiText } from "@/i18n/uiText";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentFields, type AdjustmentField } from "@/components/editor/AdjustmentFields";
import type { EffectsParameters } from "@/features/editor/editor-parameters";
import type { EffectsChanges } from "@/features/editor/adjustment-commands";

const effects = [
  { key: "texture", label: "纹理" },
  { key: "clarity", label: "清晰度" },
  { key: "dehaze", label: "去朦胧" },
  { key: "vignette", label: "晕影" },
  { key: "grain", label: "颗粒", min: 0 },
] satisfies AdjustmentField[];
const grain = [
  { key: "grainSize", label: "大小", ariaLabel: "颗粒大小", min: 0, defaultValue: 25 },
  { key: "grainRoughness", label: "粗糙度", ariaLabel: "颗粒粗糙度", min: 0, defaultValue: 50 },
] satisfies AdjustmentField[];

export function EffectsPanel({
  values,
  onChange,
  disabled = false,
}: {
  values: EffectsParameters;
  onChange: (changes: EffectsChanges) => void;
  disabled?: boolean;
}) {
  const translateUi = useUiText();
  const resolved = values;
  const state = {
    values: Object.fromEntries(
      [...effects, ...grain].map(({ key }) => [key, resolved[key as keyof EffectsChanges]]),
    ),
    onChange: (key: string, value: number) => onChange({ [key]: value }),
  };
  return (
    <AdjustmentSection title={translateUi("效果")} defaultOpen={false}>
      <AdjustmentFields controls={effects} {...state} disabled={disabled} />
      <AdjustmentFields controls={grain} {...state} disabled={disabled || resolved.grain === 0} />
    </AdjustmentSection>
  );
}
