import type { ComponentProps, ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function IconTooltip({
  label,
  side = "top",
  className,
  contentClassName,
  children,
}: {
  label: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
  className?: string;
  contentClassName?: string;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex shrink-0 has-data-[state=open]:opacity-100", className)}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={8} className={contentClassName}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
