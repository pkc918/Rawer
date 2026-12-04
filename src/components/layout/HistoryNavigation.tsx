import { ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";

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
  const { t } = useTranslation();
  const back = t("navigation.back");
  const forward = t("navigation.forward");
  return (
    <nav aria-label={t("navigation.history")} className="flex shrink-0 items-center gap-1">
      <IconTooltip label={back} side="bottom">
        <Button
          type="button"
          variant="toolbar"
          size="icon"
          aria-label={back}
          disabled={!canGoBack || !onBack}
          onClick={onBack}
          className="size-7"
        >
          <ArrowLeft aria-hidden="true" className="size-4.5" strokeWidth={1.6} />
        </Button>
      </IconTooltip>
      <IconTooltip label={forward} side="bottom">
        <Button
          type="button"
          variant="toolbar"
          size="icon"
          aria-label={forward}
          disabled={!canGoForward || !onForward}
          onClick={onForward}
          className="size-7"
        >
          <ArrowRight aria-hidden="true" className="size-4.5" strokeWidth={1.6} />
        </Button>
      </IconTooltip>
    </nav>
  );
}
