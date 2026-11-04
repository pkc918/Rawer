import { useId, useState, type CSSProperties } from "react";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";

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
}: {
  label: string;
  ariaLabel?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  gradient?: string;
  disabled?: boolean;
}) {
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const commitInput = () => {
    const parsed = draft?.trim() ? Number(draft) : NaN;
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onChange(Number((Math.round(clamped / step) * step).toFixed(decimals)));
    }
    setDraft(null);
  };

  return (
    <div className={disabled ? "space-y-1 opacity-40" : "space-y-1"}>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="text-[11px] text-foreground/85">
          {label}
        </label>
        <Input
          id={inputId}
          aria-label={`${ariaLabel}数值`}
          disabled={disabled}
          inputMode="decimal"
          value={draft ?? value.toFixed(decimals)}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitInput}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") setDraft(null);
          }}
          className="h-6 w-13 rounded-md border-0 bg-foreground/[0.04] px-1.5 py-0 text-right text-[11px] shadow-none tabular-nums hover:bg-foreground/[0.07] focus-visible:bg-background/80 md:text-[11px] dark:bg-white/[0.06]"
        />
      </div>
      <Slider
        aria-label={ariaLabel}
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([next]) => {
          onChange(next);
          setDraft(null);
        }}
        style={{ "--adjustment-track": gradient } as CSSProperties}
        className="h-4 [&_[data-slot=slider-range]]:bg-transparent [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:rounded-[3px] [&_[data-slot=slider-thumb]]:border-foreground/30 [&_[data-slot=slider-thumb]]:bg-zinc-50 [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:rounded-none [&_[data-slot=slider-track]]:[background:var(--adjustment-track)]"
      />
    </div>
  );
}
