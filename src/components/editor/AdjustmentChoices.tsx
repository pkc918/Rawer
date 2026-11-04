import { Button } from "@/components/ui/button";

export function AdjustmentChoices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: string; label: string; color?: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-0.5 rounded-lg bg-foreground/[0.04] p-0.5"
    >
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          variant="ghost"
          size="xs"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className="h-7 min-w-0 flex-1 gap-1 rounded-md px-1 text-[10px] text-muted-foreground hover:bg-background/40 aria-pressed:bg-background/80 aria-pressed:text-foreground dark:aria-pressed:bg-white/10"
        >
          {option.color && (
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ background: option.color }}
            />
          )}
          {option.label}
        </Button>
      ))}
    </div>
  );
}
