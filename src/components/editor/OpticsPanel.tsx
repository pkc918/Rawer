import { useState } from "react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentToggle } from "@/components/editor/AdjustmentToggle";
import {
  AdjustmentFields,
  useAdjustmentValues,
  type AdjustmentField,
} from "@/components/editor/AdjustmentFields";

const controls = [
  { key: "distortion", label: "扭曲度" },
  { key: "vignette", label: "镜头晕影" },
] satisfies AdjustmentField[];

export function OpticsPanel() {
  const [removeAberration, setRemoveAberration] = useState(false);
  const [correction, setCorrection] = useState(false);
  const state = useAdjustmentValues(controls);
  return (
    <AdjustmentSection title="光学" defaultOpen={false}>
      <AdjustmentToggle
        label="移除色差"
        checked={removeAberration}
        onChange={setRemoveAberration}
      />
      <AdjustmentToggle label="启用镜头校正" checked={correction} onChange={setCorrection} />
      <AdjustmentFields controls={controls} {...state} disabled={!correction} />
    </AdjustmentSection>
  );
}
