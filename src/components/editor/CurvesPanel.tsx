import { useUiText } from "@/i18n/uiText";
import { useEffect, useState } from "react";
import { ChevronDown, CircleHelp, Crosshair, RotateCcw, Trash2 } from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { CurveGraph } from "@/components/editor/CurveGraph";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  curveRegions,
  curveRegionLabels as regionLabels,
  linearCurve,
  resolveCurves,
  type CurveChanges,
  type CurveChannel,
  type CurveSettings,
  type CurveTool,
} from "@/features/editor/curves";
import type { PhotoAnalysis } from "@/features/editor/use-photo-analysis";

const channels = [
  { value: "rgb", label: "RGB", color: "#a1a1aa" },
  { value: "red", label: "红", color: "#f87171" },
  { value: "green", label: "绿", color: "#4ade80" },
  { value: "blue", label: "蓝", color: "#60a5fa" },
] as const;
const modes = [
  { value: "point", label: "点曲线" },
  { value: "parametric", label: "参数曲线" },
];
const presets = [
  { value: "linear", label: "线性", points: linearCurve() },
  {
    value: "medium",
    label: "中等对比度",
    points: [
      { x: 0, y: 0 },
      { x: 64, y: 48 },
      { x: 128, y: 128 },
      { x: 192, y: 208 },
      { x: 255, y: 255 },
    ],
  },
  {
    value: "strong",
    label: "强对比度",
    points: [
      { x: 0, y: 0 },
      { x: 64, y: 32 },
      { x: 128, y: 128 },
      { x: 192, y: 224 },
      { x: 255, y: 255 },
    ],
  },
];

function CurveValueInput({
  label,
  value,
  onChange,
  min = 0,
  max = 255,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      disabled={disabled}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const n = draft?.trim() ? Number(draft) : NaN;
        if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n))));
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setDraft(null);
        }
      }}
      className="h-6 w-14 rounded-md border-0 bg-foreground/[0.04] px-1.5 text-right text-[11px] tabular-nums shadow-none md:text-[11px]"
    />
  );
}

export function CurvesPanel({
  values,
  onChange,
  onPreview,
  disabled = false,
  analysis,
  target,
  onTargetChange,
  sampleInput,
  targetPoint,
}: {
  values: CurveSettings;
  onChange: (changes: CurveChanges) => void;
  onPreview: (curves?: CurveSettings) => void;
  disabled?: boolean;
  analysis?: PhotoAnalysis;
  target?: CurveTool;
  onTargetChange?: (target?: CurveTool) => void;
  sampleInput?: number;
  targetPoint?: { index: number };
}) {
  const translateUi = useUiText();
  const [mode, setMode] = useState<"point" | "parametric">("point");
  const [channel, setChannel] = useState<CurveChannel>("rgb");
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    if (targetPoint !== undefined) setSelected(targetPoint.index);
  }, [targetPoint]);
  const curves = resolveCurves(values),
    points = curves[channel];
  const index = Math.min(selected, points.length - 1),
    point = points[index];
  const targetEnabled =
    target?.mode === mode && target.channel === (mode === "parametric" ? "rgb" : channel);
  const preset =
    presets.find((p) => JSON.stringify(p.points) === JSON.stringify(points))?.value ?? "custom";
  const presetLabel = translateUi(presets.find((p) => p.value === preset)?.label ?? "自定义");
  const canDelete = index > 0 && index < points.length - 1;
  function editPoint(axis: "x" | "y", value: number) {
    const next = resolveCurves(curves);
    const min = axis === "x" && index > 0 ? points[index - 1].x + 1 : 0;
    const max = axis === "x" && index < points.length - 1 ? points[index + 1].x - 1 : 255;
    next[channel][index][axis] = Math.max(min, Math.min(max, value));
    onChange(next);
  }
  function resetCurrent() {
    if (mode === "point") onChange({ [channel]: linearCurve() });
    else onChange({ parametric: resolveCurves().parametric });
    setSelected(0);
  }
  const parametricChange = (key: (typeof curveRegions)[number], value: number, commit: boolean) => {
    const next = resolveCurves(curves);
    next.parametric[key] = value;
    if (commit) {
      onChange(next);
      onPreview();
    } else onPreview(next);
  };
  return (
    <AdjustmentSection
      title={translateUi("曲线")}
      onOpenChange={(open) => {
        if (!open) {
          onTargetChange?.();
          onPreview();
        }
      }}
    >
      <AdjustmentChoices
        compact
        label={translateUi("曲线模式")}
        options={modes}
        value={mode}
        onChange={(value) => {
          onPreview();
          onTargetChange?.();
          setMode(value as typeof mode);
        }}
      />
      {mode === "point" && (
        <AdjustmentChoices
          compact
          label={translateUi("曲线通道")}
          options={channels}
          value={channel}
          onChange={(value) => {
            onPreview();
            onTargetChange?.();
            setChannel(value as CurveChannel);
            setSelected(0);
          }}
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <IconTooltip
            label={
              targetEnabled
                ? translateUi("退出照片目标调整（Esc）")
                : translateUi("照片目标调整：在照片上拖动，调整对应影调")
            }
          >
            <Button
              variant="ghost"
              size="icon"
              className="size-7 rounded-md aria-pressed:bg-foreground/10"
              disabled={disabled || !onTargetChange}
              aria-label={translateUi("曲线照片目标调整")}
              aria-pressed={targetEnabled}
              onClick={() =>
                onTargetChange?.(
                  targetEnabled
                    ? undefined
                    : { mode, channel: mode === "parametric" ? "rgb" : channel },
                )
              }
            >
              <Crosshair className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip
            label={mode === "point" ? translateUi("重置当前通道") : translateUi("重置参数曲线")}
          >
            <Button
              variant="ghost"
              size="icon"
              className="size-7 rounded-md"
              disabled={disabled}
              aria-label={translateUi("重置当前曲线")}
              onClick={resetCurrent}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <Button
          variant="ghost"
          size="xs"
          className="h-6 px-1.5 text-[10px] text-muted-foreground"
          disabled={disabled}
          onClick={() => {
            onChange(resolveCurves());
            setSelected(0);
          }}
        >
          {translateUi("重置全部曲线")}
        </Button>
      </div>
      {targetEnabled && (
        <p role="status" className="text-[10px] leading-4 text-muted-foreground">
          {translateUi("在照片上上下拖动调节对应影调，Esc 退出。")}
        </p>
      )}
      <CurveGraph
        key={`${mode}:${channel}`}
        curves={curves}
        mode={mode}
        channel={mode === "parametric" ? "rgb" : channel}
        selected={index}
        onSelected={setSelected}
        onChange={onChange}
        onPreview={onPreview}
        disabled={disabled}
        analysis={analysis}
        sampleInput={targetEnabled ? sampleInput : undefined}
      />
      {mode === "point" ? (
        <>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label className="flex items-center gap-1.5">
              <span>{translateUi("输入")}</span>
              <CurveValueInput
                key={`${channel}:${index}:x`}
                label={translateUi("{{v1}}曲线输入数值", [channel.toUpperCase()])}
                value={point.x}
                disabled={disabled}
                onChange={(v) => editPoint("x", v)}
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span>{translateUi("输出")}</span>
              <CurveValueInput
                key={`${channel}:${index}:y`}
                label={translateUi("{{v1}}曲线输出数值", [channel.toUpperCase()])}
                value={point.y}
                disabled={disabled}
                onChange={(v) => editPoint("y", v)}
              />
            </label>
            <div className="flex size-6 shrink-0 items-center justify-center">
              {canDelete && (
                <IconTooltip label={translateUi("删除控制点")}>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 shrink-0"
                    aria-label={translateUi("删除曲线控制点")}
                    disabled={disabled}
                    onClick={() => {
                      const next = resolveCurves(curves);
                      next[channel].splice(index, 1);
                      setSelected(index - 1);
                      onChange(next);
                    }}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </IconTooltip>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="text-[10px] text-muted-foreground">{translateUi("预设")}</span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={disabled}
                    aria-label={translateUi("曲线预设：{{v1}}", [presetLabel])}
                    className="h-6 gap-1 rounded-md px-1.5 text-[11px] font-normal text-foreground/80 hover:bg-foreground/[0.04] data-[state=open]:bg-foreground/[0.04]"
                  >
                    {presetLabel}
                    <ChevronDown aria-hidden="true" className="size-3 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-36 rounded-lg">
                  <DropdownMenuRadioGroup
                    value={preset}
                    onValueChange={(value) => {
                      const p = presets.find((item) => item.value === value);
                      if (p) {
                        onChange({ [channel]: p.points });
                        setSelected(0);
                      }
                    }}
                  >
                    {presets.map((p) => (
                      <DropdownMenuRadioItem key={p.value} value={p.value} className="text-[11px]">
                        {translateUi(p.label)}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <IconTooltip
              label={translateUi(
                "单击加点，拖动调节；双击或 Delete 删除。Shift 锁定输入，Alt 精细调整，方向键微调。",
              )}
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label={translateUi("曲线操作说明")}
                className="size-6 rounded-md text-muted-foreground"
              >
                <CircleHelp aria-hidden="true" className="size-3.5" />
              </Button>
            </IconTooltip>
          </div>
        </>
      ) : (
        <>
          <Slider
            aria-label={translateUi("参数曲线区域分界")}
            thumbLabels={[
              translateUi("阴影与暗调分界"),
              translateUi("暗调与亮调分界"),
              translateUi("亮调与高光分界"),
            ]}
            thumbTooltips={curves.parametric.splits.map((value, index) =>
              translateUi("{{v1}}分界 · {{v2}}（{{v3}}%）· 左右拖动", [
                [translateUi("阴影／暗调"), translateUi("暗调／亮调"), translateUi("亮调／高光")][
                  index
                ],
                value,
                Math.round((value / 255) * 100),
              ]),
            )}
            min={1}
            max={254}
            step={1}
            minStepsBetweenThumbs={1}
            disabled={disabled}
            value={curves.parametric.splits}
            onReset={() => {
              onChange({ parametric: { splits: resolveCurves().parametric.splits } });
              onPreview();
            }}
            onValueChange={(splits) => {
              const next = resolveCurves(curves);
              next.parametric.splits = splits as [number, number, number];
              onPreview(next);
            }}
            onValueCommit={(splits) => {
              onChange({ parametric: { splits: splits as [number, number, number] } });
              onPreview();
            }}
            onPointerCancel={() => onPreview()}
            className="h-4 cursor-ew-resize [&_[data-slot=slider-range]]:bg-transparent [&_[data-slot=slider-thumb]]:size-2.5 [&_[data-slot=slider-thumb]]:rounded-[2px] [&_[data-slot=slider-track]]:h-0.5"
          />
          <div className="grid grid-cols-4 text-center text-[9px] text-muted-foreground">
            <span>{translateUi("阴影")}</span>
            <span>{translateUi("暗调")}</span>
            <span>{translateUi("亮调")}</span>
            <span>{translateUi("高光")}</span>
          </div>
          {[...curveRegions].reverse().map((key) => (
            <div key={key} className="space-y-1">
              <label className="flex items-center justify-between gap-2 text-[11px]">
                <span>{translateUi(regionLabels[key])}</span>
                <CurveValueInput
                  label={translateUi("曲线{{v1}}数值", [translateUi(regionLabels[key])])}
                  value={curves.parametric[key]}
                  min={-100}
                  max={100}
                  disabled={disabled}
                  onChange={(value) => parametricChange(key, value, true)}
                />
              </label>
              <Slider
                aria-label={translateUi("曲线{{v1}}", [translateUi(regionLabels[key])])}
                thumbTooltips={[
                  `${translateUi(regionLabels[key])} · ${curves.parametric[key] > 0 ? "+" : ""}${curves.parametric[key]}`,
                ]}
                disabled={disabled}
                min={-100}
                max={100}
                step={1}
                value={[curves.parametric[key]]}
                onReset={() => parametricChange(key, resolveCurves().parametric[key], true)}
                onValueChange={([value]) => parametricChange(key, value, false)}
                onValueCommit={([value]) => parametricChange(key, value, true)}
                onPointerCancel={() => onPreview()}
                className="h-4 cursor-ew-resize [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:rounded-[3px] [&_[data-slot=slider-track]]:h-1"
              />
            </div>
          ))}
          <div className="flex justify-end">
            <IconTooltip
              label={translateUi(
                "图内上下拖动调节对应影调；下方三个分界点可左右拖动，调整区域范围。方向键可精细调整分界。",
              )}
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label={translateUi("参数曲线操作说明")}
                className="size-6 rounded-md text-muted-foreground"
              >
                <CircleHelp aria-hidden="true" className="size-3.5" />
              </Button>
            </IconTooltip>
          </div>
        </>
      )}
      {(channel === "rgb" || mode === "parametric") && (
        <div className="space-y-1 border-t border-foreground/[0.06] pt-2">
          <label className="flex items-center justify-between text-[11px]">
            <span title={translateUi("0 保持综合色彩强度，100 使用标准逐通道曲线")}>
              {translateUi("精细饱和度")}
            </span>
            <CurveValueInput
              label={translateUi("曲线精细饱和度数值")}
              value={curves.refineSaturation}
              max={100}
              disabled={disabled}
              onChange={(value) => onChange({ refineSaturation: value })}
            />
          </label>
          <Slider
            aria-label={translateUi("曲线精细饱和度")}
            thumbTooltips={[translateUi("精细饱和度 · {{v1}}", [curves.refineSaturation])]}
            disabled={disabled}
            min={0}
            max={100}
            value={[curves.refineSaturation]}
            onReset={() => {
              onChange({ refineSaturation: resolveCurves().refineSaturation });
              onPreview();
            }}
            onValueChange={([value]) => onPreview({ ...curves, refineSaturation: value })}
            onValueCommit={([value]) => {
              onChange({ refineSaturation: value });
              onPreview();
            }}
            onPointerCancel={() => onPreview()}
            className="h-4 [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:rounded-[3px] [&_[data-slot=slider-track]]:h-1"
          />
        </div>
      )}
    </AdjustmentSection>
  );
}
