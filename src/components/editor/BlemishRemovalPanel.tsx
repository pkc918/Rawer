import { useUiText } from "@/i18n/uiText";
import { ChevronDown, Frame, ScanLine, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { RetouchSettings } from "@/features/editor/retouch";
import { RetouchActions } from "./RetouchActions";

const controls = [
  { key: "reflections", label: "反射", Icon: Frame, hint: "当前没有可用的反射分离模型。" },
  { key: "people", label: "人物", Icon: Users, hint: "当前没有可用的人物识别与填补模型。" },
  { key: "dust", label: "污点", Icon: ScanLine, hint: "自动查找并处理颜色均匀区域内的灰尘斑点。" },
] as const;

export function BlemishRemovalPanel({
  settings,
  onSettingsChange,
  onDetectDust,
  dustStatus,
  disabled,
}: {
  settings: RetouchSettings;
  onSettingsChange: (settings: RetouchSettings) => void;
  onDetectDust?: () => void;
  dustStatus?: string;
  disabled: boolean;
}) {
  const translateUi = useUiText();
  return (
    <section
      aria-label={translateUi("去除瑕疵")}
      className="space-y-2 rounded-xl bg-background/50 p-3 dark:bg-white/[0.04]"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold">{translateUi("去除瑕疵")}</h3>
        <RetouchActions
          title={translateUi("去除瑕疵")}
          values={settings}
          onChange={onSettingsChange}
          disabled={disabled}
        />
      </div>
      {controls.map(({ key, label, Icon, hint }) => (
        <Collapsible key={key} className="rounded-lg bg-foreground/[0.035]">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="group h-8 w-full justify-start gap-2 rounded-lg px-2 text-[11px]"
            >
              <Icon className="text-muted-foreground" />
              {translateUi(label)}
              {key === "dust" && settings.strokes.length > 0 && (
                <span className="text-muted-foreground tabular-nums">
                  {settings.strokes.length}
                </span>
              )}
              <ChevronDown className="ml-auto text-muted-foreground group-data-[state=closed]:-rotate-90" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2 px-2 pt-1 pb-2">
            <p className="text-[11px] leading-relaxed text-muted-foreground">{translateUi(hint)}</p>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={disabled || key !== "dust" || !onDetectDust}
              onClick={key === "dust" ? onDetectDust : undefined}
            >
              {key === "dust" && settings.strokes.length > 0
                ? translateUi("重新检测")
                : translateUi("应用")}
            </Button>
            {key === "dust" && dustStatus && (
              <p role="status" className="text-[11px] text-muted-foreground">
                {dustStatus}
              </p>
            )}
          </CollapsibleContent>
        </Collapsible>
      ))}
    </section>
  );
}
