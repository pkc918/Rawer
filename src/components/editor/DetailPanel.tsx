import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import {
  AdjustmentFields,
  useAdjustmentValues,
  type AdjustmentField,
} from "@/components/editor/AdjustmentFields";

const groups = [
  {
    title: "锐化",
    controls: [
      {
        key: "sharpening",
        label: "数量",
        ariaLabel: "锐化数量",
        min: 0,
        max: 150,
        defaultValue: 40,
      },
      {
        key: "radius",
        label: "半径",
        ariaLabel: "锐化半径",
        min: 0.5,
        max: 3,
        step: 0.1,
        decimals: 1,
        defaultValue: 1,
      },
      { key: "detail", label: "细节", ariaLabel: "锐化细节", min: 0, defaultValue: 25 },
      { key: "masking", label: "蒙版", ariaLabel: "锐化蒙版", min: 0 },
    ],
  },
  {
    title: "降噪",
    controls: [
      { key: "luminanceNoise", label: "明亮度", ariaLabel: "明亮度降噪", min: 0 },
      { key: "luminanceDetail", label: "明亮度细节", min: 0, defaultValue: 50 },
      { key: "colorNoise", label: "颜色", ariaLabel: "颜色降噪", min: 0, defaultValue: 25 },
      { key: "colorDetail", label: "颜色细节", min: 0, defaultValue: 50 },
      { key: "smoothness", label: "颜色平滑度", min: 0, defaultValue: 50 },
    ],
  },
] satisfies { title: string; controls: AdjustmentField[] }[];
const controls = groups.flatMap((group) => group.controls);

export function DetailPanel() {
  const state = useAdjustmentValues(controls);
  return (
    <AdjustmentSection title="细节" defaultOpen={false}>
      {groups.map((group) => (
        <div key={group.title} role="group" aria-label={group.title} className="space-y-3">
          <p className="pt-1 text-[10px] font-medium text-muted-foreground">{group.title}</p>
          <AdjustmentFields controls={group.controls} {...state} />
        </div>
      ))}
    </AdjustmentSection>
  );
}
