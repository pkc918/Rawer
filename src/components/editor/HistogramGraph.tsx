import { useUiText } from "@/i18n/uiText";
import { useCallback, useEffect, useRef, useState } from "react";
import { Triangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  histogramDragValue,
  histogramRegions,
  type ClippingWarnings,
} from "@/features/editor/histogram";
import type { PhotoAnalysis } from "@/features/editor/use-photo-analysis";
import type { PhotoAdjustments } from "@/features/projects/types";

export type HistogramGraphProps = {
  analysis?: PhotoAnalysis;
  linesOnly?: boolean;
  values?: PhotoAdjustments;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  warnings?: ClippingWarnings;
  rgb?: readonly [number, number, number];
  onWarningsChange?: (warnings: ClippingWarnings) => void;
  onWarningPreview?: (warning?: keyof ClippingWarnings) => void;
  onPreview?: (patch?: Partial<PhotoAdjustments>) => void;
  onChange?: (patch: Partial<PhotoAdjustments>) => void;
};

export function HistogramGraph({
  analysis,
  linesOnly = false,
  values,
  disabled = false,
  loading = false,
  loadingText,
  warnings = { shadows: false, highlights: false },
  rgb,
  onWarningsChange,
  onWarningPreview,
  onPreview,
  onChange,
}: HistogramGraphProps) {
  const translateUi = useUiText();
  const [activeRegion, setActiveRegion] = useState<number>();
  const drag = useRef<
    | { pointerId: number; region: number; x: number; width: number; start: number; value: number }
    | undefined
  >(undefined);
  const previewCallback = useRef(onPreview);
  previewCallback.current = onPreview;
  const warningCallback = useRef(onWarningPreview);
  warningCallback.current = onWarningPreview;
  useEffect(
    () => () => {
      if (drag.current) previewCallback.current?.();
      warningCallback.current?.();
    },
    [],
  );
  const editable = !disabled && Boolean(onChange && onPreview && analysis);
  const region = activeRegion === undefined ? undefined : histogramRegions[activeRegion];
  const cancel = useCallback(() => {
    if (!drag.current) return;
    drag.current = undefined;
    previewCallback.current?.();
    setActiveRegion(undefined);
  }, []);
  useEffect(() => {
    if (disabled || !analysis) cancel();
  }, [disabled, analysis, cancel]);
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [cancel]);

  return (
    <>
      <h3 className="mb-1 text-xs leading-5 font-semibold">{translateUi("直方图")}</h3>
      <div className="relative overflow-hidden rounded-lg bg-zinc-900 pt-8 ring-1 ring-white/5 ring-inset">
        <div
          aria-label={translateUi("直方图溢出警告")}
          className="pointer-events-none absolute inset-x-1 top-1 z-10 flex items-center justify-between"
        >
          <TooltipProvider delayDuration={0}>
            {(
              [
                ["shadows", translateUi("暗部"), "text-blue-400"],
                ["highlights", translateUi("高光"), "text-red-400"],
              ] as const
            ).map(([key, label, color]) => (
              <Tooltip key={key}>
                <TooltipTrigger asChild>
                  <span className="pointer-events-auto inline-flex shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={translateUi("{{v1}}溢出警告", [label])}
                      aria-pressed={warnings[key]}
                      disabled={!analysis || !onWarningsChange}
                      onPointerEnter={() => onWarningPreview?.(key)}
                      onPointerLeave={() => onWarningPreview?.()}
                      onFocus={() => onWarningPreview?.(key)}
                      onBlur={() => onWarningPreview?.()}
                      onClick={() => onWarningsChange?.({ ...warnings, [key]: !warnings[key] })}
                      className={cn(
                        "size-6",
                        warnings[key] && "bg-foreground/10 ring-1 ring-foreground/20",
                        analysis?.clipped[key] ? color : "text-zinc-400",
                      )}
                    >
                      <Triangle
                        aria-hidden="true"
                        strokeWidth={2.5}
                        className={cn("size-3.5", analysis?.clipped[key] && "fill-current")}
                      />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent
                  side="bottom"
                  sideOffset={6}
                  className="max-w-56 space-y-1 text-left"
                >
                  <p className="font-medium">{translateUi("{{v1}}溢出警告", [label])}</p>
                  <p>
                    {key === "shadows"
                      ? translateUi("在照片上用蓝色标出纯黑区域。")
                      : translateUi("在照片上用红色标出颜色通道溢出的高光区域。")}
                  </p>
                  <p className="opacity-75">{translateUi("悬停预览，点击保持；J 切换全部。")}</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </TooltipProvider>
        </div>
        <svg
          viewBox="0 0 255 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={translateUi("RGB 叠加直方图，横轴从左到右表示暗部到亮部，纵轴表示像素数量")}
          className="block h-32 w-full"
        >
          {analysis && (
            <>
              {!linesOnly && (
                <path d={analysis.paths.luminance} fill="#a1a1aa" fillOpacity="0.35" />
              )}
              <g className="isolate">
                {(
                  [
                    ["red", "#f87171"],
                    ["green", "#4ade80"],
                    ["blue", "#60a5fa"],
                  ] as const
                ).map(([channel, color]) => (
                  <path
                    key={channel}
                    d={
                      linesOnly
                        ? analysis.paths[channel]
                            .replace(/^M0,100 L/, "M")
                            .replace(/ L255,100 Z$/, "")
                        : analysis.paths[channel]
                    }
                    fill={linesOnly ? "none" : color}
                    fillOpacity="0.55"
                    stroke={color}
                    strokeOpacity="0.9"
                    strokeWidth={linesOnly ? 1.25 : 0.8}
                    vectorEffect="non-scaling-stroke"
                    className="mix-blend-screen"
                  />
                ))}
              </g>
            </>
          )}
        </svg>
        {analysis && (
          <div
            role="group"
            aria-label={translateUi("拖动调整影调")}
            className="absolute inset-0 flex"
          >
            {histogramRegions.map((control, index) => (
              <div
                key={control.key}
                role="slider"
                tabIndex={editable ? 0 : -1}
                aria-label={translateUi("直方图{{v1}}", [translateUi(control.label)])}
                aria-disabled={!editable}
                aria-valuemin={control.min}
                aria-valuemax={control.max}
                aria-valuenow={values?.[control.key] ?? 0}
                aria-valuetext={`${values?.[control.key] ?? 0}${control.key === "exposure" ? " EV" : ""}`}
                aria-description={
                  editable
                    ? translateUi("{{v1}}：左右拖动，双击重置；方向键微调", [
                        translateUi(control.label),
                      ])
                    : translateUi("{{v1}}：当前照片暂不支持调整", [translateUi(control.label)])
                }
                className={cn(
                  "h-full min-w-0 flex-1 touch-none outline-none select-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white/60",
                  editable ? "cursor-ew-resize" : "cursor-default",
                  activeRegion === index && "bg-white/10",
                )}
                onPointerEnter={() => {
                  if (!drag.current) setActiveRegion(index);
                }}
                onPointerLeave={() => {
                  if (!drag.current) setActiveRegion(undefined);
                }}
                onFocus={() => setActiveRegion(index)}
                onBlur={() => {
                  cancel();
                  setActiveRegion(undefined);
                }}
                onPointerDown={(event) => {
                  if (!editable || event.button !== 0 || drag.current) return;
                  event.preventDefault();
                  event.currentTarget.focus({ preventScroll: true });
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const start = values?.[control.key] ?? 0;
                  drag.current = {
                    pointerId: event.pointerId,
                    region: index,
                    x: event.clientX,
                    width: event.currentTarget.parentElement!.getBoundingClientRect().width,
                    start,
                    value: start,
                  };
                  setActiveRegion(index);
                }}
                onPointerMove={(event) => {
                  const current = drag.current;
                  if (!current || current.pointerId !== event.pointerId || current.region !== index)
                    return;
                  const next = histogramDragValue(
                    control,
                    current.start,
                    (event.clientX - current.x) / Math.max(1, current.width),
                  );
                  if (next === current.value) return;
                  current.value = next;
                  onPreview?.({ [control.key]: next });
                }}
                onPointerUp={(event) => {
                  const current = drag.current;
                  if (!current || current.pointerId !== event.pointerId) return;
                  drag.current = undefined;
                  if (current.value !== current.start) onChange?.({ [control.key]: current.value });
                  onPreview?.();
                  event.currentTarget.releasePointerCapture(event.pointerId);
                  const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
                  const inside =
                    event.pointerType !== "touch" &&
                    event.clientX >= bounds.left &&
                    event.clientX < bounds.right &&
                    event.clientY >= bounds.top &&
                    event.clientY < bounds.bottom;
                  setActiveRegion(
                    inside
                      ? Math.floor(
                          ((event.clientX - bounds.left) / bounds.width) * histogramRegions.length,
                        )
                      : undefined,
                  );
                }}
                onPointerCancel={cancel}
                onLostPointerCapture={cancel}
                onDoubleClick={() => {
                  if (editable) onChange?.({ [control.key]: 0 });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    cancel();
                    return;
                  }
                  if (!editable || drag.current) return;
                  const direction = ["ArrowRight", "ArrowUp"].includes(event.key)
                    ? 1
                    : ["ArrowLeft", "ArrowDown"].includes(event.key)
                      ? -1
                      : 0;
                  if (!direction && event.key !== "Home" && event.key !== "End") return;
                  event.preventDefault();
                  const next =
                    event.key === "Home"
                      ? control.min
                      : event.key === "End"
                        ? control.max
                        : histogramDragValue(
                            control,
                            values?.[control.key] ?? 0,
                            (direction * control.step * (event.shiftKey ? 10 : 1)) /
                              (control.max - control.min),
                          );
                  onChange?.({ [control.key]: next });
                }}
              />
            ))}
          </div>
        )}
        {region && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-10 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-md bg-black/80 px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-sm ring-1 ring-white/15 tabular-nums"
          >
            <span className="text-white/75">{translateUi(region.label)}</span>
            <span className="font-medium">
              {activeRegion !== undefined && editable
                ? `${(values?.[region.key] ?? 0).toFixed(region.key === "exposure" ? 2 : 0)}${region.key === "exposure" ? " EV" : ""}`
                : translateUi("暂不可调")}
            </span>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex h-4 items-center justify-between text-[10px] text-muted-foreground tabular-nums">
        {rgb ? (
          <span
            aria-label={translateUi("预览像素 RGB 数值")}
            title={translateUi("当前预览的 RGB 数值（0–255）")}
          >
            R {rgb[0]}　G {rgb[1]}　B {rgb[2]}
          </span>
        ) : (
          <span role={loading ? "status" : undefined}>
            {loading
              ? (loadingText ?? translateUi("正在加载原尺寸图像…"))
              : disabled
                ? translateUi("当前照片暂不可调")
                : linesOnly
                  ? null
                  : translateUi("左右拖动调节 · 双击重置")}
          </span>
        )}
      </div>
    </>
  );
}
