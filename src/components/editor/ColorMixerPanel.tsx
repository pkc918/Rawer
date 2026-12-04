import { useUiText } from "@/i18n/uiText";
import { useEffect, useState } from "react";
import {
  Check,
  CircleHelp,
  Copy,
  ClipboardPaste,
  Crosshair,
  Eye,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  mixerColors,
  mixerAxes,
  mixerAxisLabels,
  mixerGradient,
  neutralMix,
  resolveMixer,
  hasMixerEdits,
  hasColorMix,
  type MixerAxis,
  type MixerColor,
  type MixerColorSample,
  type MixerSettings,
  type MixerChanges,
} from "@/features/editor/color-mixer";

const views = [
  { value: "color", label: "颜色" },
  ...mixerAxes.map((value) => ({ value, label: mixerAxisLabels[value] })),
];
export function ColorMixerPanel({
  values,
  onChange,
  onPreview,
  disabled = false,
  target,
  onTargetChange,
  sampledColor,
  canTarget = false,
  onCopy,
  onPaste,
  canPaste = false,
}: {
  values: MixerSettings;
  onChange: (changes: MixerChanges) => void;
  onPreview: (settings?: MixerSettings) => void;
  disabled?: boolean;
  target?: MixerAxis;
  onTargetChange?: (axis?: MixerAxis) => void;
  sampledColor?: MixerColorSample;
  canTarget?: boolean;
  onCopy?: (settings: MixerSettings) => void;
  onPaste?: () => void;
  canPaste?: boolean;
}) {
  const translateUi = useUiText();
  const [selected, setSelected] = useState<MixerColor>("red");
  const [view, setView] = useState<"color" | MixerAxis>("color");
  const [targetAxis, setTargetAxis] = useState<MixerAxis>("saturation");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (sampledColor) setSelected(sampledColor.color);
  }, [sampledColor]);
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => setCopied(false), 1800);
      return () => clearTimeout(timer);
    }
  }, [copied]);
  const mixer = resolveMixer(values);
  const changed = hasMixerEdits(mixer);
  const controlsDisabled = disabled || !mixer.enabled;
  const color = mixerColors.find((c) => c.key === selected)!;
  function stopTarget() {
    onTargetChange?.();
    onPreview();
  }
  function slider(key: MixerColor, axis: MixerAxis, label: string) {
    const c = mixerColors.find((c) => c.key === key)!;
    const patch = (value: number): MixerChanges => ({ [key]: { [axis]: value } });
    return (
      <AdjustmentSlider
        key={`${key}:${axis}`}
        label={label}
        ariaLabel={translateUi("{{v1}} · {{v2}}", [
          translateUi(c.label),
          translateUi(mixerAxisLabels[axis]),
        ])}
        value={mixer[key][axis]}
        disabled={controlsDisabled}
        centered
        gradient={mixerGradient(key, axis)}
        onChange={(value) => {
          const next = resolveMixer(mixer);
          next[key][axis] = value;
          onPreview(next);
        }}
        onCommit={(value) => onChange(patch(value))}
        onCancel={() => onPreview()}
        onReset={() => onChange(patch(0))}
      />
    );
  }
  return (
    <AdjustmentSection
      title={translateUi("混色器")}
      modified={changed}
      onOpenChange={(open) => {
        if (!open) stopTarget();
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5">
          <IconTooltip
            label={
              mixer.enabled
                ? translateUi("停用混色器，对比效果")
                : translateUi("混色器已停用，数值已保留。点击启用。")
            }
            contentClassName="max-w-60 leading-5"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={disabled}
              aria-label={translateUi("启用混色器")}
              aria-pressed={mixer.enabled}
              onClick={() => {
                stopTarget();
                onChange({ enabled: !mixer.enabled });
              }}
            >
              {mixer.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip
            label={
              target
                ? translateUi(
                    "正在调整{{v1}}：在照片上上下拖动，Shift 精细调整，Esc 退出。切换视图可选择调整参数。",
                    [translateUi(mixerAxisLabels[target])],
                  )
                : translateUi(
                    "照片目标调整：{{v1}}。在照片上上下拖动，也可切换 HSL 视图选择参数。",
                    [translateUi(mixerAxisLabels[view === "color" ? targetAxis : view])],
                  )
            }
            contentClassName="max-w-60 leading-5"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={controlsDisabled || !canTarget || !onTargetChange}
              aria-label={translateUi("混色器照片目标调整")}
              aria-pressed={Boolean(target)}
              className="aria-pressed:bg-foreground/10"
              onClick={() => {
                onPreview();
                onTargetChange?.(target ? undefined : view === "color" ? targetAxis : view);
              }}
            >
              <Crosshair className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip
            label={
              copied ? translateUi("已复制，可切换照片后粘贴") : translateUi("仅复制混色器设置")
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={disabled || !onCopy}
              aria-label={translateUi("复制混色器设置")}
              onClick={() => {
                onCopy?.(resolveMixer(mixer));
                setCopied(true);
              }}
            >
              {copied ? (
                <Check aria-hidden="true" className="size-3.5 text-primary" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5" />
              )}
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("粘贴混色器设置到当前照片")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={disabled || !canPaste}
              aria-label={translateUi("粘贴混色器设置")}
              onClick={() => {
                stopTarget();
                onPaste?.();
              }}
            >
              <ClipboardPaste className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <div className="flex items-center gap-1">
          <IconTooltip
            label={translateUi(
              "影响整张照片中的相近颜色。双击参数名称归零；画面目标调整支持 Shift 精细拖动、方向键微调，Esc 退出。",
            )}
            contentClassName="max-w-60 leading-5"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("混色器使用说明")}
              className="text-muted-foreground"
            >
              <CircleHelp aria-hidden="true" className="size-3.5" />
            </Button>
          </IconTooltip>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-6 px-1 text-[10px] text-muted-foreground"
            disabled={disabled || !changed}
            onClick={() => {
              stopTarget();
              onChange(resolveMixer());
            }}
          >
            {translateUi("重置全部")}
          </Button>
        </div>
      </div>
      <AdjustmentChoices
        compact
        label={translateUi("混色器视图")}
        options={views}
        value={view}
        disabled={disabled}
        onChange={(value) => {
          onPreview();
          setView(value as typeof view);
          if (value !== "color") {
            setTargetAxis(value as MixerAxis);
            if (target) onTargetChange?.(value as MixerAxis);
          }
        }}
      />
      <span role="status" className="sr-only">
        {copied
          ? translateUi("已复制，可切换照片后粘贴。")
          : !mixer.enabled
            ? translateUi("混色器已停用，调整数值已保留。")
            : ""}
      </span>
      {view === "color" ? (
        <>
          <div
            role="group"
            aria-label={translateUi("混色器色域")}
            className="flex justify-between gap-0.5"
          >
            {mixerColors.map((item) => (
              <IconTooltip
                key={item.key}
                label={`${translateUi(item.label)}${hasColorMix(mixer[item.key]) ? translateUi(" · 已修改") : ""}`}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={translateUi(item.label)}
                  aria-pressed={selected === item.key}
                  onClick={() => {
                    onPreview();
                    setSelected(item.key);
                  }}
                  className="relative size-6 rounded-full aria-pressed:bg-foreground/10"
                >
                  <span
                    aria-hidden="true"
                    className="size-3.5 rounded-full"
                    style={{
                      background: item.color,
                      outline: selected === item.key ? `1px solid ${item.color}` : undefined,
                      outlineOffset: 2,
                    }}
                  />
                  {hasColorMix(mixer[item.key]) && (
                    <span
                      aria-label={translateUi("已修改")}
                      className="absolute right-0 bottom-0 size-1 rounded-full bg-foreground/70"
                    />
                  )}
                </Button>
              </IconTooltip>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <p className="text-[10px] text-muted-foreground">{translateUi(color.label)}</p>
            <IconTooltip label={translateUi("重置{{v1}}", [color.label])}>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={disabled || !hasColorMix(mixer[selected])}
                aria-label={translateUi("重置当前颜色")}
                onClick={() => onChange({ [selected]: neutralMix() })}
              >
                <RotateCcw className="size-3" />
              </Button>
            </IconTooltip>
          </div>
          {mixerAxes.map((axis) => slider(selected, axis, mixerAxisLabels[axis]))}
        </>
      ) : (
        <div className="space-y-3">{mixerColors.map((c) => slider(c.key, view, c.label))}</div>
      )}
    </AdjustmentSection>
  );
}
