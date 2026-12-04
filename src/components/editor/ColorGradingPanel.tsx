import { useUiText } from "@/i18n/uiText";
import { useEffect, useRef, useState } from "react";
import { CircleHelp, Copy, ClipboardPaste, Eye, EyeOff, RotateCcw } from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { ColorGradingWheel } from "@/components/editor/ColorGradingWheel";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { cn } from "@/lib/utils";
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
  values: GradingSettings;
  disabled?: boolean;
  onChange: (changes: GradingChanges) => void;
  onPreview: (grading?: GradingSettings) => void;
  onCopy: (grading: GradingSettings) => void;
  onPaste: () => void;
  canPaste?: boolean;
}) {
  const translateUi = useUiText();
  const [view, setView] = useState("three");
  const [range, setRange] = useState<GradingRange>("midtones");
  const [copied, setCopied] = useState(false);
  const [wheelCopy, setWheelCopy] = useState<ColorGrade>();
  const grading = resolveGrading(values);
  const controlsDisabled = disabled || !grading.enabled;
  const label = translateUi(gradingRanges.find(({ key }) => key === range)!.label);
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
      label={translateUi(title)}
      ariaLabel={translateUi("{{v1}}分级{{v2}}", [translateUi(label), translateUi(title)])}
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
      title={translateUi("颜色分级")}
      modified={hasGradingEdits(grading)}
      onOpenChange={(open) => {
        if (!open) onPreview();
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5">
          <IconTooltip
            label={
              grading.enabled
                ? translateUi("停用颜色分级，对比效果（保留设置）")
                : translateUi("启用颜色分级")
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("启用颜色分级")}
              aria-pressed={grading.enabled}
              disabled={disabled}
              onClick={() => commit({ enabled: !grading.enabled })}
            >
              {grading.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip
            label={
              copied ? translateUi("已复制颜色分级") : translateUi("复制颜色分级，可切换照片后粘贴")
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("复制颜色分级")}
              disabled={disabled}
              onClick={() => {
                onCopy(resolveGrading(grading));
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("粘贴颜色分级到当前照片")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("粘贴颜色分级")}
              disabled={disabled || !canPaste}
              onClick={() => {
                onPreview();
                onPaste();
              }}
            >
              <ClipboardPaste className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("重置全部颜色分级")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("重置全部颜色分级")}
              disabled={disabled || !hasGradingEdits(grading)}
              onClick={() => commit(resolveGrading())}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <IconTooltip
          label={translateUi(
            "在色轮内拖动染色，外圈只调色相。Shift 锁定色相，⌘/Ctrl 锁定饱和度，⌥/Alt 精细调整，Esc 取消。混合控制影调重叠，平衡向右扩大高光作用范围。",
          )}
          contentClassName="max-w-64 leading-5"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={translateUi("颜色分级操作帮助")}
          >
            <CircleHelp className="size-3.5 text-muted-foreground" />
          </Button>
        </IconTooltip>
      </div>
      <AdjustmentChoices
        compact
        label={translateUi("颜色分级视图")}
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
                aria-label={translateUi("精调{{v1}}分级", [translateUi(title)])}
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
                {translateUi(title)}
              </Button>
              <ColorGradingWheel
                compact
                label={translateUi(title)}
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
                label={translateUi("明亮度")}
                ariaLabel={translateUi("{{v1}}分级明亮度", [translateUi(title)])}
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
              <IconTooltip label={translateUi("复制{{v1}}颜色轮", [label])}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={translateUi("复制当前颜色轮")}
                  disabled={controlsDisabled}
                  onClick={() => setWheelCopy({ ...grade })}
                >
                  <Copy className="size-3" />
                </Button>
              </IconTooltip>
              <IconTooltip label={translateUi("粘贴到当前颜色轮")}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={translateUi("粘贴当前颜色轮")}
                  disabled={controlsDisabled || !wheelCopy}
                  onClick={() => wheelCopy && commit({ [range]: { ...wheelCopy } })}
                >
                  <ClipboardPaste className="size-3" />
                </Button>
              </IconTooltip>
              <IconTooltip label={translateUi("重置{{v1}}颜色轮", [label])}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={translateUi("重置当前颜色轮")}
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
            translateUi("色相"),
            0,
            359,
            "linear-gradient(to right, #e76a68, #daca60, #6cba79, #5dbdbb, #6a86dc, #ca78bc, #e76a68)",
          )}
          {slider(
            "saturation",
            translateUi("饱和度"),
            0,
            100,
            `linear-gradient(to right, #a1a1aa, hsl(${grade.hue} 100% 60%))`,
          )}
          {slider(
            "luminance",
            translateUi("明亮度"),
            -100,
            100,
            "linear-gradient(to right, #27272a, #a1a1aa, #fafafa)",
          )}
        </div>
      )}
      <div className="space-y-3 border-t border-foreground/8 pt-3">
        <AdjustmentSlider
          label={translateUi("混合")}
          ariaLabel={translateUi("颜色分级混合")}
          value={grading.blending}
          min={0}
          disabled={controlsDisabled || view === "global"}
          onChange={(blending) => onPreview({ ...grading, blending })}
          onCommit={(blending) => commit({ blending })}
          onCancel={() => onPreview()}
          onReset={() => commit({ blending: 50 })}
        />
        <AdjustmentSlider
          label={translateUi("平衡")}
          ariaLabel={translateUi("颜色分级平衡")}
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
          label={translateUi("总强度")}
          ariaLabel={translateUi("颜色分级总强度")}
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
          ? translateUi("已复制，可切换照片后粘贴")
          : !grading.enabled
            ? translateUi("颜色分级已停用，设置已保留")
            : view === "three"
              ? translateUi("点击影调名称进入精调 · 双击色轮清除染色")
              : translateUi("拖动外圈只调色相 · ⌥/Alt 精细调整")}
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
  const translateUi = useUiText();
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
    <IconTooltip label={translateUi("按住对比：临时关闭{{v1}}颜色轮，松开恢复", [label])}>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={translateUi("按住对比当前颜色轮")}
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
