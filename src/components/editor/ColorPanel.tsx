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
  cameraLook,
}: {
  values: ColorParameters;
  defaults: ColorParameters;
  onChange: (patch: Partial<ColorParameters>) => void;
  disabled?: boolean;
  raw?: boolean;
  cameraLook?: import("@/features/editor/camera-look").RawCameraLook | null;
}) {
  return (
    <AdjustmentSection title="颜色">
      {raw && (
        <div className="mb-4 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-foreground/85">配置文件</span>
          <span className="flex items-center gap-2 text-muted-foreground">
            {cameraLook ? "相机匹配" : "基础显影"}
            {cameraLook && (
              <svg
                width="44"
                height="24"
                viewBox="0 0 44 24"
                aria-label="原照影调曲线"
                role="img"
                className="rounded border border-foreground/10 bg-foreground/[0.03]"
              >
                <path
                  d={Array.from(
                    { length: 65 },
                    (_, i) =>
                      `${i ? "L" : "M"}${(i * 42) / 64 + 1},${23 - 22 * cameraLook.tone[Math.min(4095, i * 64)]}`,
                  ).join(" ")}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1"
                />
              </svg>
            )}
          </span>
        </div>
      )}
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
            : raw && key === "tint"
              ? { min: -150, max: 150, step: 0.1, decimals: 1 }
              : {})}
          value={values[key] ?? undefined}
          disabled={disabled}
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
