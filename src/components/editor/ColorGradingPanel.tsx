import { useEffect, useRef, useState } from "react";
import { CircleHelp, Copy, ClipboardPaste, Eye, EyeOff, RotateCcw } from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { ColorGradingWheel } from "@/components/editor/ColorGradingWheel";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { cn } from "@/lib/utils";
import type { PhotoAdjustments } from "@/features/projects/types";
import {
  gradingRanges,
  hasGrade,
  hasGradingEdits,
  neutralGrade,
  resolveGrading,
  type ColorGrade,
  type GradingRange,
  type GradingSettings,
  type GradingChanges,
} from "@/features/editor/color-grading";

const views = [
  { value: "three", label: "三轮" },
  ...gradingRanges.map(({ key, label }) => ({ value: key, label })),
];
export function ColorGradingPanel({
  values,
  disabled = false,
  onChange,
  onPreview,
  onCopy,
  onPaste,
  canPaste = false,
}: {
  values: PhotoAdjustments;
  disabled?: boolean;
  onChange: (changes: GradingChanges) => void;
  onPreview: (grading?: GradingSettings) => void;
  onCopy: (grading: GradingSettings) => void;
  onPaste: () => void;
  canPaste?: boolean;
}) {
  const [view, setView] = useState("three");
  const [range, setRange] = useState<GradingRange>("midtones");
  const [copied, setCopied] = useState(false);
  const [wheelCopy, setWheelCopy] = useState<ColorGrade>();
  const grading = resolveGrading(values.grading);
  const controlsDisabled = disabled || !grading.enabled;
  const label = gradingRanges.find(({ key }) => key === range)!.label;
  const grade = grading[range];
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const previewGrade = (key: GradingRange, patch: Partial<ColorGrade>) => {
    setRange(key);
    onPreview({ ...grading, [key]: { ...grading[key], ...patch } });
  };
  const commit = (changes: GradingChanges) => onChange(changes);
  const slider = (
    axis: keyof ColorGrade,
    title: string,
    min: number,
    max: number,
    gradient: string,
  ) => (
    <AdjustmentSlider
      label={title}
      ariaLabel={`${label}分级${title}`}
      value={grade[axis]}
      min={min}
      max={max}
      disabled={controlsDisabled}
      gradient={gradient}
      unit={axis === "hue" ? "°" : undefined}
      centered={axis === "luminance"}
      onChange={(value) => previewGrade(range, { [axis]: value })}
      onCommit={(value) => commit({ [range]: { [axis]: value } })}
      onCancel={() => onPreview()}
      onReset={() => commit({ [range]: { [axis]: 0 } })}
    />
  );
  return (
    <AdjustmentSection
      title="颜色分级"
      modified={hasGradingEdits(grading)}
      onOpenChange={(open) => {
        if (!open) onPreview();
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5">
          <IconTooltip
            label={grading.enabled ? "停用颜色分级，对比效果（保留设置）" : "启用颜色分级"}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="启用颜色分级"
              aria-pressed={grading.enabled}
              disabled={disabled}
              onClick={() => commit({ enabled: !grading.enabled })}
            >
              {grading.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip label={copied ? "已复制颜色分级" : "复制颜色分级，可切换照片后粘贴"}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="复制颜色分级"
              disabled={disabled}
              onClick={() => {
                onCopy(resolveGrading(grading));
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label="粘贴颜色分级到当前照片">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="粘贴颜色分级"
              disabled={disabled || !canPaste}
              onClick={() => {
                onPreview();
                onPaste();
              }}
            >
              <ClipboardPaste className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label="重置全部颜色分级">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="重置全部颜色分级"
              disabled={disabled || !hasGradingEdits(grading)}
              onClick={() => commit(resolveGrading())}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <IconTooltip
          label="在色轮内拖动染色，外圈只调色相。Shift 锁定色相，⌘/Ctrl 锁定饱和度，⌥/Alt 精细调整，Esc 取消。混合控制影调重叠，平衡向右扩大高光作用范围。"
          contentClassName="max-w-64 leading-5"
        >
          <Button type="button" variant="ghost" size="icon-xs" aria-label="颜色分级操作帮助">
            <CircleHelp className="size-3.5 text-muted-foreground" />
          </Button>
        </IconTooltip>
      </div>
      <AdjustmentChoices
        compact
        label="颜色分级视图"
        options={views}
        value={view}
        onChange={(next) => {
          onPreview();
          setView(next);
          if (next !== "three") setRange(next as GradingRange);
        }}
      />
      {view === "three" ? (
        <div className="grid grid-cols-3 gap-3 pt-2 pb-1">
          {gradingRanges.slice(0, 3).map(({ key, label: title }) => (
            <div key={key} className="min-w-0 space-y-3">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={`精调${title}分级`}
                aria-pressed={key === range}
                className={cn(
                  "h-6 w-full gap-1 px-0 text-[10px] text-muted-foreground",
                  key === range && "bg-foreground/5 text-foreground",
                )}
                onClick={() => {
                  onPreview();
                  setRange(key);
                  setView(key);
                }}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    hasGrade(grading[key]) ? "bg-primary" : "bg-foreground/15",
                  )}
                />
                {title}
              </Button>
              <ColorGradingWheel
                compact
                label={title}
                value={grading[key]}
                disabled={controlsDisabled}
                onPreview={(next) => previewGrade(key, next)}
                onCommit={(next) => commit({ [key]: next })}
                onCancel={() => onPreview()}
              />
              <div className="text-center text-[9px] text-muted-foreground tabular-nums">
                {grading[key].hue}° · {grading[key].saturation}%
              </div>
              <AdjustmentSlider
                label="明亮度"
                ariaLabel={`${title}分级明亮度`}
                compact
                value={grading[key].luminance}
                disabled={controlsDisabled}
                centered
                onChange={(luminance) => previewGrade(key, { luminance })}
                onCommit={(luminance) => commit({ [key]: { luminance } })}
                onCancel={() => onPreview()}
                onReset={() => commit({ [key]: { luminance: 0 } })}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3 rounded-lg bg-foreground/[0.025] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium">
              <span
                className="size-2 rounded-full border border-foreground/10"
                style={{ background: `hsl(${grade.hue} ${grade.saturation}% 60%)` }}
              />
              {label}
            </span>
            <div className="flex gap-0.5">
              <WheelCompare
                disabled={controlsDisabled || !hasGrade(grade)}
                label={label}
                onStart={() => onPreview({ ...grading, [range]: neutralGrade() })}
                onEnd={() => onPreview()}
              />
              <IconTooltip label={`复制${label}颜色轮`}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="复制当前颜色轮"
                  disabled={controlsDisabled}
                  onClick={() => setWheelCopy({ ...grade })}
                >
                  <Copy className="size-3" />
                </Button>
              </IconTooltip>
              <IconTooltip label="粘贴到当前颜色轮">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="粘贴当前颜色轮"
                  disabled={controlsDisabled || !wheelCopy}
                  onClick={() => wheelCopy && commit({ [range]: { ...wheelCopy } })}
                >
                  <ClipboardPaste className="size-3" />
                </Button>
              </IconTooltip>
              <IconTooltip label={`重置${label}颜色轮`}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="重置当前颜色轮"
                  disabled={controlsDisabled || !Object.values(grade).some((v) => v !== 0)}
                  onClick={() => commit({ [range]: neutralGrade() })}
                >
                  <RotateCcw className="size-3" />
                </Button>
              </IconTooltip>
            </div>
          </div>
          <div className="py-2">
            <ColorGradingWheel
              label={label}
              value={grade}
              disabled={controlsDisabled}
              onPreview={(next) => previewGrade(range, next)}
              onCommit={(next) => commit({ [range]: next })}
              onCancel={() => onPreview()}
            />
          </div>
          {slider(
            "hue",
            "色相",
            0,
            359,
            "linear-gradient(to right, #e76a68, #daca60, #6cba79, #5dbdbb, #6a86dc, #ca78bc, #e76a68)",
          )}
          {slider(
            "saturation",
            "饱和度",
            0,
            100,
            `linear-gradient(to right, #a1a1aa, hsl(${grade.hue} 100% 60%))`,
          )}
          {slider(
            "luminance",
            "明亮度",
            -100,
            100,
            "linear-gradient(to right, #27272a, #a1a1aa, #fafafa)",
          )}
        </div>
      )}
      <div className="space-y-3 border-t border-foreground/8 pt-3">
        <AdjustmentSlider
          label="混合"
          ariaLabel="颜色分级混合"
          value={grading.blending}
          min={0}
          disabled={controlsDisabled || view === "global"}
          onChange={(blending) => onPreview({ ...grading, blending })}
          onCommit={(blending) => commit({ blending })}
          onCancel={() => onPreview()}
          onReset={() => commit({ blending: 50 })}
        />
        <AdjustmentSlider
          label="平衡"
          ariaLabel="颜色分级平衡"
          value={grading.balance}
          centered
          disabled={controlsDisabled || view === "global"}
          onChange={(balance) => onPreview({ ...grading, balance })}
          onCommit={(balance) => commit({ balance })}
          onCancel={() => onPreview()}
          onReset={() => commit({ balance: 0 })}
          gradient="linear-gradient(to right, #52525b, #a1a1aa, #fafafa)"
        />
        <AdjustmentSlider
          label="总强度"
          ariaLabel="颜色分级总强度"
          value={grading.amount}
          min={0}
          disabled={controlsDisabled}
          onChange={(amount) => onPreview({ ...grading, amount })}
          onCommit={(amount) => commit({ amount })}
          onCancel={() => onPreview()}
          onReset={() => commit({ amount: 100 })}
        />
      </div>
      <p role="status" className="min-h-4 text-[10px] leading-4 text-muted-foreground">
        {copied
          ? "已复制，可切换照片后粘贴"
          : !grading.enabled
            ? "颜色分级已停用，设置已保留"
            : view === "three"
              ? "点击影调名称进入精调 · 双击色轮清除染色"
              : "拖动外圈只调色相 · ⌥/Alt 精细调整"}
      </p>
    </AdjustmentSection>
  );
}

function WheelCompare({
  disabled,
  label,
  onStart,
  onEnd,
}: {
  disabled: boolean;
  label: string;
  onStart: () => void;
  onEnd: () => void;
}) {
  const held = useRef(false);
  const callbacks = useRef({ onStart, onEnd });
  callbacks.current = { onStart, onEnd };
  const stop = () => {
    if (!held.current) return;
    held.current = false;
    callbacks.current.onEnd();
  };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") stop();
    };
    window.addEventListener("blur", stop);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("blur", stop);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const start = () => {
    if (disabled || held.current) return;
    held.current = true;
    callbacks.current.onStart();
  };
  return (
    <IconTooltip label={`按住对比：临时关闭${label}颜色轮，松开恢复`}>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="按住对比当前颜色轮"
        disabled={disabled && !held.current}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          start();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onBlur={stop}
        onKeyDown={(event) => {
          if ([" ", "Enter"].includes(event.key)) {
            event.preventDefault();
            start();
          }
        }}
        onKeyUp={(event) => {
          if ([" ", "Enter"].includes(event.key)) {
            event.preventDefault();
            stop();
          }
        }}
      >
        <Eye className="size-3" />
      </Button>
    </IconTooltip>
  );
}
