import { useUiText } from "@/i18n/uiText";
import { useRef, type ReactNode } from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  RotateCcw,
  RotateCw,
  Ruler,
  Unlock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { AdjustmentSlider } from "./AdjustmentSlider";
import {
  defaultCrop,
  fitCropRotation,
  setCropAspect,
  type CropSettings,
} from "@/features/editor/crop";

import type { OrientationAction } from "@/features/editor/geometry";
import { cn } from "@/lib/utils";

const quickRatios = [
  ["1:1", 1],
  ["4:3", 4 / 3],
  ["16:9", 16 / 9],
] as const;
const otherRatios = [
  ["3:2", 3 / 2],
  ["5:4", 5 / 4],
  ["5:7", 5 / 7],
] as const;
const pressedStyle =
  "aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs";
const toolButtonStyle =
  "rounded-full text-muted-foreground aria-pressed:bg-foreground/10 aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-foreground/15";
const orientationButtons = [
  ["left", "逆时针旋转 90°", RotateCcw],
  ["right", "顺时针旋转 90°", RotateCw],
  ["flipX", "水平翻转", FlipVertical2],
  ["flipY", "垂直翻转", FlipHorizontal2],
] as const;

export function CropPanel({
  straightening = false,
  onStraighteningChange,
  imageAspect = 1,
  values,
  disabled,
  onChange,
  onOrient,
  grid,
  onGridChange,
  children,
}: {
  straightening?: boolean;
  onStraighteningChange?: (value: boolean) => void;
  imageAspect?: number;
  values: CropSettings;
  disabled: boolean;
  onChange: (values: CropSettings) => void;
  onOrient: (action: OrientationAction) => void;
  grid: boolean;
  onGridChange: (value: boolean) => void;
  children: ReactNode;
}) {
  const translateUi = useUiText();
  const angleBase = useRef<CropSettings>(undefined);
  const angleLimit = Math.abs(angleBase.current?.angle ?? values.angle) > 45 ? 180 : 45;
  const presets = [...quickRatios, ["原始比例", imageAspect] as const, ...otherRatios];
  const full = values.width === 1 && values.height === 1 && values.angle === 0;
  const aspect = values.aspect;
  const preset =
    aspect === null
      ? full
        ? "原始比例"
        : "自由"
      : (presets.find(([, ratio]) => Math.abs(ratio - aspect) < 1e-6)?.[0] ?? "自定义");
  const quickSelected = quickRatios.some(([label]) => label === preset);
  const changeAngle = (angle: number) =>
    onChange(fitCropRotation(angleBase.current ?? values, angle, imageAspect));

  function selectPreset(value: string) {
    if (value === "完全") {
      onChange({ ...defaultCrop });
      return;
    }
    const ratio = presets.find(([label]) => label === value)?.[1];
    if (value === "自由" || ratio !== undefined)
      onChange(setCropAspect(values, ratio ?? null, imageAspect));
  }

  return (
    <section
      aria-label={translateUi("裁剪设置")}
      className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
    >
      <div className="space-y-3 px-4 py-3">
        <header className="flex items-center justify-between">
          <h2 className="text-xs font-semibold">{translateUi("裁剪")}</h2>
          <IconTooltip label={translateUi("重置裁剪")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={translateUi("重置裁剪")}
              disabled={disabled}
              onClick={() => {
                angleBase.current = undefined;
                onStraighteningChange?.(false);
                onChange({ ...defaultCrop });
              }}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </header>
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">{translateUi("预设")}</span>
            <div className="flex items-center gap-1">
              <IconTooltip label={translateUi("切换横竖比例")}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={translateUi("切换横竖比例")}
                  className={toolButtonStyle}
                  disabled={disabled}
                  onClick={() =>
                    onChange(
                      setCropAspect(
                        values,
                        1 / (aspect ?? (values.width * imageAspect) / values.height),
                        imageAspect,
                      ),
                    )
                  }
                >
                  <ArrowLeftRight className="size-3.5" />
                </Button>
              </IconTooltip>
              <IconTooltip
                label={values.locked ? translateUi("解锁裁剪比例") : translateUi("锁定裁剪比例")}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={translateUi("锁定裁剪比例")}
                  aria-pressed={values.locked}
                  className={toolButtonStyle}
                  disabled={disabled}
                  onClick={() =>
                    onChange({
                      ...values,
                      locked: !values.locked,
                      aspect: values.locked ? null : (values.width * imageAspect) / values.height,
                    })
                  }
                >
                  {values.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
                </Button>
              </IconTooltip>
            </div>
          </div>
          <div
            role="group"
            aria-label={translateUi("裁剪比例预设")}
            className="grid grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.75fr)] gap-0.5 rounded-full bg-foreground/5 p-0.5"
          >
            {quickRatios.map(([label, ratio]) => (
              <Button
                key={label}
                type="button"
                variant="ghost"
                size="sm"
                aria-label={translateUi(label)}
                aria-pressed={preset === label}
                disabled={disabled}
                className={cn(
                  "h-7 rounded-full px-1 text-[11px] text-muted-foreground tabular-nums",
                  pressedStyle,
                )}
                onClick={() => onChange(setCropAspect(values, ratio, imageAspect))}
              >
                {translateUi(label)}
              </Button>
            ))}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={translateUi("裁剪宽高比")}
                  disabled={disabled}
                  className={cn(
                    "h-7 min-w-0 gap-1 rounded-full px-1.5 text-[11px] text-muted-foreground",
                    !quickSelected && "bg-background text-foreground shadow-xs",
                  )}
                >
                  <span className="truncate">
                    {translateUi(quickSelected ? "更多比例" : preset)}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-3 shrink-0 text-muted-foreground"
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuRadioGroup value={preset} onValueChange={selectPreset}>
                  {["原始比例", "自由", "完全"].map((label) => (
                    <DropdownMenuRadioItem key={label} value={label}>
                      {translateUi(label)}
                    </DropdownMenuRadioItem>
                  ))}
                  <DropdownMenuSeparator />
                  {otherRatios.map(([label]) => (
                    <DropdownMenuRadioItem key={label} value={label}>
                      {translateUi(label)}
                    </DropdownMenuRadioItem>
                  ))}
                  {preset === "自定义" && (
                    <DropdownMenuRadioItem value={preset} disabled>
                      {translateUi(preset)}
                    </DropdownMenuRadioItem>
                  )}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="min-w-0 flex-1"
            onPointerDownCapture={(event) => {
              if ((event.target as Element).closest('[data-slot="slider"]'))
                angleBase.current = values;
            }}
            onPointerUp={() => {
              angleBase.current = undefined;
            }}
            onPointerCancel={() => {
              angleBase.current = undefined;
            }}
            onBlur={() => {
              angleBase.current = undefined;
            }}
            onKeyDownCapture={() => {
              angleBase.current = undefined;
            }}
          >
            <AdjustmentSlider
              label={translateUi("角度")}
              ariaLabel={translateUi("裁剪角度")}
              value={values.angle}
              min={-angleLimit}
              max={angleLimit}
              step={0.01}
              decimals={2}
              gradient="var(--border)"
              centered
              disabled={disabled}
              onChange={changeAngle}
              onReset={() => changeAngle(0)}
            />
          </div>
          <IconTooltip label={straightening ? translateUi("取消拉直") : translateUi("拉直工具")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={translateUi("拉直工具")}
              aria-pressed={straightening}
              className={toolButtonStyle}
              disabled={disabled}
              onClick={() => onStraighteningChange?.(!straightening)}
            >
              <Ruler className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <label className="flex items-center justify-between text-[11px] text-muted-foreground">
          {translateUi("三分线")}
          <Switch
            size="sm"
            checked={grid}
            onCheckedChange={onGridChange}
            disabled={disabled}
            aria-label={translateUi("显示三分线")}
          />
        </label>
      </div>

      <section
        aria-label={translateUi("旋转和翻转")}
        className="space-y-2 border-t border-foreground/8 px-4 py-3"
      >
        <h3 className="text-xs font-semibold">{translateUi("旋转和翻转")}</h3>
        <div className="grid grid-cols-4 gap-0.5 rounded-full bg-foreground/5 p-0.5">
          {orientationButtons.map(([action, label, Icon]) => (
            <IconTooltip key={action} label={translateUi(label)}>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={translateUi(label)}
                className="h-8 w-full rounded-full"
                disabled={disabled}
                onClick={() => onOrient(action)}
              >
                <Icon aria-hidden="true" className="size-4" />
              </Button>
            </IconTooltip>
          ))}
        </div>
      </section>

      {children}
    </section>
  );
}
