import { useState } from "react";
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

export function LightPanel() {
  const [values, setValues] = useState({
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
  });

  return (
    <AdjustmentSection title="亮">
      {lightControls.map(({ key, ...control }) => (
        <AdjustmentSlider
          key={key}
          {...control}
          value={values[key]}
          onChange={(value) => setValues((current) => ({ ...current, [key]: value }))}
        />
      ))}
    </AdjustmentSection>
  );
}
