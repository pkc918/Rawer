import { useUiText } from "@/i18n/uiText";
import { useId, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export function AdjustmentSection({
  title,
  children,
  defaultOpen = false,
  onOpenChange,
  modified = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  modified?: boolean;
}) {
  const translateUi = useUiText();
  const titleId = useId();

  return (
    <Collapsible defaultOpen={defaultOpen} onOpenChange={onOpenChange} asChild>
      <section
        aria-labelledby={titleId}
        className="overflow-hidden rounded-xl bg-background/50 dark:bg-white/[0.04]"
      >
        <h3>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              id={titleId}
              className="group h-10 w-full justify-between gap-2 rounded-xl px-3 text-xs font-semibold hover:bg-foreground/[0.035] focus-visible:ring-inset"
            >
              <span className="flex items-center gap-2">
                <span>{translateUi(title)}</span>
                {modified && (
                  <span
                    aria-label={translateUi("已修改")}
                    className="size-1.5 rounded-full bg-primary"
                  />
                )}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-3.5 text-muted-foreground transition-transform duration-200 ease-out group-data-[state=closed]:-rotate-90 motion-reduce:transition-none"
              />
            </Button>
          </CollapsibleTrigger>
        </h3>
        <CollapsibleContent>
          <div className="space-y-3 px-3 pt-1 pb-4">{children}</div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
