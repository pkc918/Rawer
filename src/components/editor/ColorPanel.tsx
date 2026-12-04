import { useUiText } from "@/i18n/uiText";
import type { ColorParameters } from "@/features/editor/editor-parameters";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";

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
  const translateUi = useUiText();
  return (
    <AdjustmentSection title={translateUi("颜色")}>
      <div className="mb-4 flex items-center gap-2">
        <span className="shrink-0 text-[11px] text-foreground/85">{translateUi("白平衡")}</span>
        <IconTooltip label={translateUi("恢复原照白平衡")}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={translateUi("重置白平衡")}
            disabled={disabled}
            className="ml-auto size-6 rounded-md text-muted-foreground"
            onClick={() =>
              onChange({
                whiteBalance: defaults.whiteBalance,
                temperature: defaults.temperature,
                tint: defaults.tint,
                legacyWhiteBalance: undefined,
              })
            }
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
          </Button>
        </IconTooltip>
      </div>
      {colorControls.map(({ key, ...control }) => (
        <AdjustmentSlider
          key={key}
          {...control}
          {...(raw && key === "temperature"
            ? {
                label: translateUi("色温"),
                min: 2000,
                max: 50000,
                step: 1,
                unit: "K",
                kelvinScale: true,
              }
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
