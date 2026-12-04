import { useUiText } from "@/i18n/uiText";
import { useEffect, useState } from "react";
import { CircleHelp, Copy, ClipboardPaste, Eye, EyeOff, RotateCcw } from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import type { AdjustmentField } from "@/components/editor/AdjustmentFields";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  resolveCalibration,
  hasCalibrationEdits,
  type CalibrationKey,
  type CalibrationSettings,
  type CalibrationChanges,
} from "@/features/editor/calibration";

type CalibrationField = Omit<AdjustmentField, "key"> & { key: CalibrationKey };

const shadows = [
  { key: "shadowTint", label: "阴影色调", gradient: "linear-gradient(to right, #49a85c, #b951bd)" },
] satisfies CalibrationField[];
const primaries = [
  {
    title: "红原色",
    controls: [
      {
        key: "redHue",
        label: "色相",
        ariaLabel: "红原色色相",
        gradient: "linear-gradient(to right, #d64c9b, #e66b55, #e7b94f)",
      },
      {
        key: "redSaturation",
        label: "饱和度",
        ariaLabel: "红原色饱和度",
        gradient: "linear-gradient(to right, #a1a1aa, #e46c61)",
      },
    ],
  },
  {
    title: "绿原色",
    controls: [
      {
        key: "greenHue",
        label: "色相",
        ariaLabel: "绿原色色相",
        gradient: "linear-gradient(to right, #d1bd50, #69b85e, #56b7ae)",
      },
      {
        key: "greenSaturation",
        label: "饱和度",
        ariaLabel: "绿原色饱和度",
        gradient: "linear-gradient(to right, #a1a1aa, #69b85e)",
      },
    ],
  },
  {
    title: "蓝原色",
    controls: [
      {
        key: "blueHue",
        label: "色相",
        ariaLabel: "蓝原色色相",
        gradient: "linear-gradient(to right, #56b7ae, #6179d9, #b467cc)",
      },
      {
        key: "blueSaturation",
        label: "饱和度",
        ariaLabel: "蓝原色饱和度",
        gradient: "linear-gradient(to right, #a1a1aa, #6179d9)",
      },
    ],
  },
] satisfies { title: string; controls: CalibrationField[] }[];

export function CalibrationPanel({
  values,
  disabled = false,
  onChange,
  onPreview,
  onCopy,
  onPaste,
  canPaste = false,
}: {
  values: CalibrationSettings;
  disabled?: boolean;
  onChange: (changes: CalibrationChanges) => void;
  onPreview: (settings?: CalibrationSettings) => void;
  onCopy: (settings: CalibrationSettings) => void;
  onPaste: () => void;
  canPaste?: boolean;
}) {
  const translateUi = useUiText();
  const settings = resolveCalibration(values);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const commit = (changes: CalibrationChanges) => {
    onPreview();
    onChange(changes);
  };
  const fields = (controls: CalibrationField[]) =>
    controls.map(({ key, ...control }) => (
      <AdjustmentSlider
        key={key}
        {...control}
        value={settings[key]}
        min={-100}
        max={100}
        centered
        disabled={disabled || !settings.enabled}
        onChange={(value) => onPreview({ ...settings, [key]: value })}
        onCommit={(value) => commit({ [key]: value })}
        onCancel={() => onPreview()}
        onReset={() => commit({ [key]: 0 })}
      />
    ));
  return (
    <AdjustmentSection
      title={translateUi("校准")}
      modified={hasCalibrationEdits(settings)}
      onOpenChange={(open) => {
        if (!open) onPreview();
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5">
          <IconTooltip
            label={
              settings.enabled
                ? translateUi("停用校准，对比效果（保留设置）")
                : translateUi("启用校准")
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("启用校准")}
              aria-pressed={settings.enabled}
              disabled={disabled}
              onClick={() => commit({ enabled: !settings.enabled })}
            >
              {settings.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip
            label={copied ? translateUi("已复制校准") : translateUi("复制校准，可切换照片后粘贴")}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("复制校准")}
              disabled={disabled}
              onClick={() => {
                onCopy({ ...settings });
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("粘贴校准到当前照片")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("粘贴校准")}
              disabled={disabled || !canPaste}
              onClick={() => {
                onPreview();
                onPaste();
              }}
            >
              <ClipboardPaste className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("重置全部校准")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("重置全部校准")}
              disabled={disabled || !hasCalibrationEdits(settings)}
              onClick={() => commit(resolveCalibration())}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <IconTooltip
          label={translateUi(
            "原色调整影响整幅画面的色彩关系。阴影色调向左偏绿、向右偏洋红。双击标签归零，拖动后松开保存，Esc 取消。",
          )}
          contentClassName="max-w-64 leading-5"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={translateUi("校准操作帮助")}
          >
            <CircleHelp className="size-3.5 text-muted-foreground" />
          </Button>
        </IconTooltip>
      </div>
      <div role="group" aria-label={translateUi("阴影校准")} className="space-y-3">
        {fields(shadows)}
      </div>
      {primaries.map((group) => (
        <div
          key={group.title}
          role="group"
          aria-label={translateUi(group.title)}
          className="space-y-3 border-t border-foreground/8 pt-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-medium text-muted-foreground">
              {translateUi(group.title)}
            </p>
            <IconTooltip label={translateUi("重置{{v1}}", [translateUi(group.title)])}>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={translateUi("重置{{v1}}", [translateUi(group.title)])}
                disabled={
                  disabled ||
                  !settings.enabled ||
                  !group.controls.some(({ key }) => settings[key] !== 0)
                }
                onClick={() =>
                  commit(Object.fromEntries(group.controls.map(({ key }) => [key, 0])))
                }
              >
                <RotateCcw className="size-3" />
              </Button>
            </IconTooltip>
          </div>
          {fields(group.controls)}
        </div>
      ))}
      <p role="status" className="min-h-4 text-[10px] leading-4 text-muted-foreground">
        {copied
          ? translateUi("已复制，可切换照片后粘贴")
          : !settings.enabled
            ? translateUi("校准已停用，设置已保留")
            : translateUi("原色调整影响整体色彩 · 双击标签归零")}
      </p>
    </AdjustmentSection>
  );
}
