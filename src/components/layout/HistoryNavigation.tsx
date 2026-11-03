import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export type HistoryNavigationProps = {
  canGoBack?: boolean;
  canGoForward?: boolean;
  onBack?: () => void;
  onForward?: () => void;
};

export function HistoryNavigation({
  canGoBack = false,
  canGoForward = false,
  onBack,
  onForward,
}: HistoryNavigationProps) {
  return (
    <nav aria-label="页面导航" className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="toolbar"
        size="icon"
        aria-label="后退"
        disabled={!canGoBack || !onBack}
        onClick={onBack}
        className="size-7"
      >
        <ArrowLeft aria-hidden="true" className="size-4.5" strokeWidth={1.6} />
      </Button>
      <Button
        type="button"
        variant="toolbar"
        size="icon"
        aria-label="前进"
        disabled={!canGoForward || !onForward}
        onClick={onForward}
        className="size-7"
      >
        <ArrowRight aria-hidden="true" className="size-4.5" strokeWidth={1.6} />
      </Button>
    </nav>
  );
}
