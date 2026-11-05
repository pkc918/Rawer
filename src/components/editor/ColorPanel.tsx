import { useState } from "react";
import type { PhotoAdjustments } from "@/features/projects/types";
import type { ColorChanges } from "@/features/editor/adjustment-commands";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import {
  rawTemperatureKelvin,
  type RawWhiteBalanceCalibration,
} from "@/features/editor/white-balance";

const whiteBalanceOptions = [
  { value: "as-shot", label: "原照设置" },
  { value: "custom", label: "自定义" },
] as const;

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
  disabled = false,
  raw = false,
  whiteBalanceCalibration,
}: {
  values: PhotoAdjustments;
  onChange: (patch: ColorChanges) => void;
  disabled?: boolean;
  raw?: boolean;
  whiteBalanceCalibration?: RawWhiteBalanceCalibration | null;
}) {
  const [customSelected, setCustomSelected] = useState(false);
  const whiteBalance =
    customSelected || values.temperatureKelvin !== undefined || values.temperature || values.tint
      ? "custom"
      : "as-shot";

  return (
    <AdjustmentSection title="颜色">
      <div className="mb-4 flex items-center gap-2">
        <span className="shrink-0 text-[11px] text-foreground/85">白平衡</span>
        <div className="ml-auto w-32 min-w-0">
          <AdjustmentChoices
            compact
            label="白平衡"
            options={whiteBalanceOptions}
            value={whiteBalance}
            disabled={disabled}
            onChange={(value) => {
              setCustomSelected(value === "custom");
              if (value === "as-shot")
                onChange({ temperature: 0, temperatureKelvin: undefined, tint: 0 });
            }}
          />
        </div>
      </div>
      {colorControls.map(({ key, ...control }) => (
        <AdjustmentSlider
          key={key}
          {...control}
          {...(raw && key === "temperature"
            ? { label: "色温", min: 2000, max: 50000, step: 1, unit: "K", kelvinScale: true }
            : {})}
          value={
            raw && key === "temperature"
              ? rawTemperatureKelvin(values, whiteBalanceCalibration)
              : (values[key] ?? 0)
          }
          disabled={disabled || (raw && key === "temperature" && !whiteBalanceCalibration)}
          onChange={(value) =>
            onChange(
              raw && key === "temperature"
                ? { temperatureKelvin: value, temperature: 0 }
                : { [key]: value },
            )
          }
        />
      ))}
    </AdjustmentSection>
  );
}
