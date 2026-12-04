import { useUiText } from "@/i18n/uiText";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { kelvinToSlider, sliderToKelvin } from "@/features/editor/white-balance";

export function AdjustmentSlider({
  label,
  ariaLabel = label,
  value,
  onChange,
  min = -100,
  max = 100,
  step = 1,
  decimals = 0,
  gradient = "linear-gradient(to right, #52525b, #d4d4d8)",
  disabled = false,
  unit,
  kelvinScale = false,
  onCommit,
  onCancel,
  onReset,
  centered = false,
  compact = false,
}: {
  label: string;
  ariaLabel?: string;
  value: number | undefined;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  gradient?: string;
  disabled?: boolean;
  unit?: string;
  kelvinScale?: boolean;
  onCommit?: (value: number) => void;
  onCancel?: () => void;
  onReset?: () => void;
  centered?: boolean;
  compact?: boolean;
}) {
  const translateUi = useUiText();
  const localizedLabel = translateUi(label);
  const localizedAriaLabel = translateUi(ariaLabel);
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const dragging = useRef(false);
  useEffect(() => {
    const cancel = () => {
      if (dragging.current && onCancel) {
        dragging.current = false;
        cancelled.current = true;
        onCancel();
      }
    };
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [onCancel]);
  // An unset source coordinate must still accept an explicit user edit.
  const unavailable = disabled;
  const reset = onReset
    ? () => {
        if (unavailable) return;
        setDraft(null);
        dragging.current = false;
        onReset();
      }
    : undefined;
  const commitInput = () => {
    const parsed = draft?.trim() ? Number(draft) : NaN;
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      (onCommit ?? onChange)(Number((Math.round(clamped / step) * step).toFixed(decimals)));
    }
    setDraft(null);
  };

  return (
    <div className={unavailable ? "space-y-1 opacity-40" : "space-y-1"}>
      <div className={cn("flex items-center justify-between", compact ? "gap-1" : "gap-3")}>
        <label
          htmlFor={inputId}
          onDoubleClick={reset}
          title={onReset ? translateUi("双击恢复默认值") : undefined}
          className={cn("text-foreground/85", compact ? "shrink-0 text-[10px]" : "text-[11px]")}
        >
          {localizedLabel}
        </label>
        <div className="relative">
          <Input
            id={inputId}
            aria-label={translateUi("{{v1}}数值", [localizedAriaLabel])}
            disabled={unavailable}
            inputMode="decimal"
            value={draft ?? value?.toFixed(decimals) ?? ""}
            placeholder="—"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitInput}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setDraft(null);
              }
            }}
            className={cn(
              "h-6 w-13 rounded-md border-0 bg-foreground/[0.04] px-1.5 py-0 text-right text-[11px] shadow-none tabular-nums hover:bg-foreground/[0.07] focus-visible:bg-background/80 md:text-[11px] dark:bg-white/[0.06]",
              unit && "w-20 pr-5",
              compact && "h-5 w-8 px-0.5 text-[10px] md:text-[10px]",
            )}
          />
          {unit && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[10px] text-muted-foreground"
            >
              {unit}
            </span>
          )}
        </div>
      </div>
      <div className="relative">
        {centered && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 z-10 h-2 w-px -translate-y-1/2 bg-foreground/35"
          />
        )}
        <Slider
          aria-label={localizedAriaLabel}
          onReset={reset}
          disabled={unavailable}
          min={kelvinScale ? 0 : min}
          max={kelvinScale ? 1000 : max}
          step={kelvinScale ? 1 : step}
          value={[kelvinScale ? kelvinToSlider(value ?? min) : (value ?? min)]}
          aria-valuetext={
            value === undefined
              ? translateUi("暂无数值")
              : `${value.toFixed(decimals)}${unit ? ` ${unit}` : ""}`
          }
          onValueChange={([next]) => {
            if (cancelled.current) return;
            onChange(kelvinScale ? sliderToKelvin(next) : next);
            setDraft(null);
          }}
          onValueCommit={
            onCommit
              ? ([next]) => {
                  dragging.current = false;
                  if (!cancelled.current) onCommit(kelvinScale ? sliderToKelvin(next) : next);
                }
              : undefined
          }
          onPointerDownCapture={() => {
            cancelled.current = false;
            dragging.current = true;
          }}
          onPointerCancel={() => {
            dragging.current = false;
            if (onCancel) {
              cancelled.current = true;
              dragging.current = false;
              onCancel();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && onCancel) {
              event.preventDefault();
              event.stopPropagation();
              cancelled.current = true;
              dragging.current = false;
              onCancel();
              return;
            }
            cancelled.current = false;
            if (!kelvinScale || value === undefined || unavailable) return;
            const direction = ["ArrowRight", "ArrowUp"].includes(event.key)
              ? 1
              : ["ArrowLeft", "ArrowDown"].includes(event.key)
                ? -1
                : 0;
            if (!direction) return;
            event.preventDefault();
            onChange(
              Math.max(min, Math.min(max, value + direction * step * (event.shiftKey ? 10 : 1))),
            );
          }}
          style={{ "--adjustment-track": gradient } as CSSProperties}
          className="h-4 [&_[data-slot=slider-range]]:bg-transparent [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:rounded-[3px] [&_[data-slot=slider-thumb]]:border-foreground/30 [&_[data-slot=slider-thumb]]:bg-zinc-50 [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:rounded-none [&_[data-slot=slider-track]]:[background:var(--adjustment-track)]"
        />
      </div>
    </div>
  );
}
