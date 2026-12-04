import { useUiText } from "@/i18n/uiText";
import { Bandage, Eraser, Info, Stamp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { RetouchActions } from "./RetouchActions";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { AdjustmentToggle } from "./AdjustmentToggle";
import {
  defaultRetouchWorkspace,
  maxRetouchStrokes,
  type RetouchMode,
  type RetouchSettings,
  type RetouchWorkspace,
} from "@/features/editor/retouch";

const modes = [
  { value: "remove", label: "移去", Icon: Eraser },
  { value: "heal", label: "修复", Icon: Bandage },
  { value: "clone", label: "仿制", Icon: Stamp },
] satisfies { value: RetouchMode; label: string; Icon: typeof Eraser }[];

export function RemovePanel({
  settings,
  onSettingsChange,
  workspace = defaultRetouchWorkspace,
  onWorkspaceChange,
  samplingReady = false,
  canVisualize = false,
  disabled,
}: {
  settings: RetouchSettings;
  onSettingsChange: (settings: RetouchSettings) => void;
  workspace?: RetouchWorkspace;
  onWorkspaceChange?: (patch: Partial<RetouchWorkspace>) => void;
  samplingReady?: boolean;
  canVisualize?: boolean;
  disabled: boolean;
}) {
  const translateUi = useUiText();
  const { mode, size, feather, opacity, showOverlay, visualizeSpots, threshold } = workspace;
  return (
    <section
      aria-label={translateUi("移去")}
      className="space-y-3 rounded-xl bg-background/50 p-3 dark:bg-white/[0.04]"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold">{translateUi("移去")}</h3>
        <RetouchActions
          title={translateUi("移去")}
          values={settings}
          onChange={onSettingsChange}
          disabled={disabled}
        />
      </div>
      <div
        role="group"
        aria-label={translateUi("修图工具")}
        className="flex w-fit gap-0.5 rounded-full bg-foreground/5 p-0.5"
      >
        {modes.map(({ value, label, Icon }) => (
          <IconTooltip key={value} label={translateUi(label)}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={translateUi(label)}
              aria-pressed={mode === value}
              disabled={disabled}
              onClick={() => onWorkspaceChange?.({ mode: value })}
              className="h-7 w-9 rounded-full text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs dark:aria-pressed:bg-white/10"
            >
              <Icon />
            </Button>
          </IconTooltip>
        ))}
      </div>
      {mode === "remove" ? (
        <div>
          <div className="flex items-center gap-1">
            <AdjustmentToggle
              label={translateUi("使用生成式 AI")}
              checked={false}
              onChange={() => {}}
              disabled
            />
            <IconTooltip label={translateUi("当前没有可用的生成式填补引擎。")}>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={translateUi("生成式移去说明")}
              >
                <Info />
              </Button>
            </IconTooltip>
          </div>
          <AdjustmentToggle
            label={translateUi("检测对象")}
            checked={false}
            onChange={() => {}}
            disabled
          />
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          {samplingReady
            ? translateUi("已设置取样点。按住 Alt / Option 点击可重新取样。")
            : translateUi("直接涂抹可自动取样。按住 Alt / Option 点击可手动取样。")}
        </p>
      )}
      <AdjustmentSlider
        label={translateUi("大小")}
        min={1}
        value={size}
        disabled={disabled}
        onChange={(size) => onWorkspaceChange?.({ size })}
      />
      {mode !== "remove" && (
        <>
          <AdjustmentSlider
            label={translateUi("羽化")}
            min={0}
            value={feather}
            disabled={disabled}
            onChange={(feather) => onWorkspaceChange?.({ feather })}
          />
          <AdjustmentSlider
            label={translateUi("不透明度")}
            min={0}
            value={opacity}
            disabled={disabled}
            onChange={(opacity) => onWorkspaceChange?.({ opacity })}
          />
        </>
      )}
      <div className="border-t border-foreground/8 pt-1">
        <AdjustmentToggle
          label={translateUi("鼠标悬停时显示叠加")}
          checked={showOverlay}
          disabled={disabled}
          onChange={(showOverlay) => onWorkspaceChange?.({ showOverlay })}
        />
        <AdjustmentToggle
          label={translateUi("使位置可见")}
          checked={visualizeSpots}
          disabled={disabled || !canVisualize}
          onChange={(visualizeSpots) => onWorkspaceChange?.({ visualizeSpots })}
        />
        {visualizeSpots && (
          <AdjustmentSlider
            label={translateUi("污点显示阈值")}
            min={0}
            value={threshold}
            disabled={disabled || !canVisualize}
            onChange={(threshold) => onWorkspaceChange?.({ threshold })}
          />
        )}
      </div>
      {settings.strokes.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-1.5 text-[11px] text-muted-foreground"
          disabled={disabled}
          onClick={() => onSettingsChange({ ...settings, strokes: settings.strokes.slice(0, -1) })}
        >
          <Trash2 className="size-3.5" />
          {translateUi("删除最近一次涂抹")}
        </Button>
      )}
      {settings.strokes.length >= maxRetouchStrokes && (
        <p className="text-[11px] text-muted-foreground">{translateUi("已达到涂抹数量上限。")}</p>
      )}
    </section>
  );
}
