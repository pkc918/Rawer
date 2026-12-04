import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUiText } from "@/i18n/uiText";

export function MaskToolButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="toolbar"
      size="icon"
      {...props}
      className={cn(
        "peer rounded-full aria-pressed:bg-zinc-200/80 aria-pressed:text-foreground dark:aria-pressed:bg-zinc-800",
        className,
      )}
    />
  );
}

export function MaskToolLabel({ label, children }: { label: string; children: ReactNode }) {
  const translateUi = useUiText();
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5">
      {children}
      <span
        aria-hidden="true"
        className="max-w-full truncate text-[10px] leading-4 text-muted-foreground peer-hover:text-foreground peer-aria-pressed:text-foreground peer-disabled:opacity-50"
      >
        {translateUi(label)}
      </span>
    </div>
  );
}
