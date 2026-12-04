import { useUiText } from "@/i18n/uiText";
import { Eye, EyeOff, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import type { RetouchSettings } from "@/features/editor/retouch";

export function RetouchActions({
  title,
  values,
  onChange,
  disabled,
}: {
  title: string;
  values: RetouchSettings;
  onChange: (values: RetouchSettings) => void;
  disabled: boolean;
}) {
  const translateUi = useUiText();
  const visibilityLabel = translateUi("{{v1}}{{v2}}效果", [
    values.enabled ? translateUi("隐藏") : translateUi("显示"),
    title,
  ]);
  return (
    <div className="flex gap-0.5">
      <IconTooltip label={translateUi("重置{{v1}}", [title])}>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
          aria-label={translateUi("重置{{v1}}", [title])}
          disabled={disabled || !values.strokes.length}
          onClick={() => onChange({ enabled: true, strokes: [] })}
        >
          <RotateCcw />
        </Button>
      </IconTooltip>
      <IconTooltip label={visibilityLabel}>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
          aria-label={visibilityLabel}
          aria-pressed={values.enabled && Boolean(values.strokes.length)}
          disabled={disabled || !values.strokes.length}
          onClick={() => onChange({ ...values, enabled: !values.enabled })}
        >
          {values.enabled ? <Eye /> : <EyeOff />}
        </Button>
      </IconTooltip>
    </div>
  );
}
