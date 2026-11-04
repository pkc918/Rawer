import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import {
  AdjustmentFields,
  useAdjustmentValues,
  type AdjustmentField,
} from "@/components/editor/AdjustmentFields";

const shadows = [
  { key: "shadowTint", label: "阴影色调", gradient: "linear-gradient(to right, #49a85c, #b951bd)" },
] satisfies AdjustmentField[];
const primaries = [
  {
    title: "红原色",
    controls: [
      {
        key: "redHue",
        label: "色相",
        ariaLabel: "红原色色相",
        gradient: "linear-gradient(to right, #d64c9b, #e66b55, #e7b94f)",
      },
      {
        key: "redSaturation",
        label: "饱和度",
        ariaLabel: "红原色饱和度",
        gradient: "linear-gradient(to right, #a1a1aa, #e46c61)",
      },
    ],
  },
  {
    title: "绿原色",
    controls: [
      {
        key: "greenHue",
        label: "色相",
        ariaLabel: "绿原色色相",
        gradient: "linear-gradient(to right, #d1bd50, #69b85e, #56b7ae)",
      },
      {
        key: "greenSaturation",
        label: "饱和度",
        ariaLabel: "绿原色饱和度",
        gradient: "linear-gradient(to right, #a1a1aa, #69b85e)",
      },
    ],
  },
  {
    title: "蓝原色",
    controls: [
      {
        key: "blueHue",
        label: "色相",
        ariaLabel: "蓝原色色相",
        gradient: "linear-gradient(to right, #56b7ae, #6179d9, #b467cc)",
      },
      {
        key: "blueSaturation",
        label: "饱和度",
        ariaLabel: "蓝原色饱和度",
        gradient: "linear-gradient(to right, #a1a1aa, #6179d9)",
      },
    ],
  },
] satisfies { title: string; controls: AdjustmentField[] }[];
const controls = [...shadows, ...primaries.flatMap((group) => group.controls)];

export function CalibrationPanel() {
  const state = useAdjustmentValues(controls);
  return (
    <AdjustmentSection title="校准" defaultOpen={false}>
      <AdjustmentFields controls={shadows} {...state} />
      {primaries.map((group) => (
        <div key={group.title} role="group" aria-label={group.title} className="space-y-3">
          <p className="pt-1 text-[10px] font-medium text-muted-foreground">{group.title}</p>
          <AdjustmentFields controls={group.controls} {...state} />
        </div>
      ))}
    </AdjustmentSection>
  );
}
