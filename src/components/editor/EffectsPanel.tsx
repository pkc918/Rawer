import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import {
  AdjustmentFields,
  useAdjustmentValues,
  type AdjustmentField,
} from "@/components/editor/AdjustmentFields";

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
const controls = [...effects, ...grain];

export function EffectsPanel() {
  const state = useAdjustmentValues(controls);
  return (
    <AdjustmentSection title="效果" defaultOpen={false}>
      <AdjustmentFields controls={effects} {...state} />
      <AdjustmentFields controls={grain} {...state} disabled={state.values.grain === 0} />
    </AdjustmentSection>
  );
}
