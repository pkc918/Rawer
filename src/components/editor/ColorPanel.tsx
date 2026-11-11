import type { ColorParameters } from "@/features/editor/editor-parameters";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";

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
  defaults,
  onChange,
  disabled = false,
  raw = false,
}: {
  values: ColorParameters;
  defaults: ColorParameters;
  onChange: (patch: Partial<ColorParameters>) => void;
  disabled?: boolean;
  raw?: boolean;
}) {
  return (
    <AdjustmentSection title="颜色">
      <div className="mb-4 flex items-center gap-2">
        <span className="shrink-0 text-[11px] text-foreground/85">白平衡</span>
        <div className="ml-auto w-32 min-w-0">
          <AdjustmentChoices
            compact
            label="白平衡"
            options={whiteBalanceOptions}
            value={values.whiteBalance}
            disabled={disabled}
            onChange={(value) => {
              onChange(
                value === "as-shot"
                  ? {
                      whiteBalance: "as-shot",
                      temperature: defaults.temperature,
                      tint: defaults.tint,
                      legacyWhiteBalance: undefined,
                    }
                  : { whiteBalance: "custom" },
              );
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
          value={values[key] ?? undefined}
          disabled={disabled}
          onReset={() => {
            if (key === "temperature" || key === "tint") {
              const temperature = key === "temperature" ? defaults.temperature : values.temperature;
              const tint = key === "tint" ? defaults.tint : values.tint;
              onChange({
                temperature,
                tint,
                whiteBalance:
                  temperature === defaults.temperature && tint === defaults.tint
                    ? defaults.whiteBalance
                    : "custom",
                legacyWhiteBalance: undefined,
              });
            } else onChange({ [key]: defaults[key] });
          }}
          onChange={(value) =>
            onChange(
              key === "temperature" || key === "tint"
                ? {
                    [key]: value,
                    whiteBalance: "custom",
                    legacyWhiteBalance: undefined,
                  }
                : { [key]: value },
            )
          }
        />
      ))}
    </AdjustmentSection>
  );
}
