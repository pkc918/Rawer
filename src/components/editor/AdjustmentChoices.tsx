import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUiText } from "@/i18n/uiText";

export function AdjustmentChoices({
  label,
  options,
  value,
  onChange,
  disabled = false,
  compact = false,
}: {
  label: string;
  options: readonly { value: string; label: string; color?: string }[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const translateUi = useUiText();
  const selectedIndex = options.findIndex((option) => option.value === value);
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "relative isolate flex bg-foreground/[0.04] p-0.5",
        compact ? "h-6 rounded-full" : "h-8 rounded-lg",
      )}
    >
      {selectedIndex >= 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0.5 left-0.5 bg-background/90 shadow-xs transition-transform duration-200 ease-out motion-reduce:transition-none dark:bg-white/10",
            compact ? "rounded-full" : "rounded-md",
            disabled && "opacity-50",
          )}
          style={{
            width: `calc((100% - 0.25rem) / ${options.length})`,
            transform: `translateX(${selectedIndex * 100}%)`,
          }}
        />
      )}
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          variant="ghost"
          size="xs"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative z-10 h-full min-w-0 flex-1 gap-1 px-1 text-[10px] text-muted-foreground transition-colors hover:bg-transparent aria-pressed:text-foreground dark:hover:bg-transparent",
            compact ? "rounded-full" : "rounded-md",
          )}
        >
          {option.color && (
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ background: option.color }}
            />
          )}
          {translateUi(option.label)}
        </Button>
      ))}
    </div>
  );
}
