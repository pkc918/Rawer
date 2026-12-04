import { useUiText } from "@/i18n/uiText";
import type { DetailView } from "@/features/editor/detail-inspector";
import { useEffect, useRef, useState } from "react";
import { CircleHelp, Copy, ClipboardPaste, Crosshair, Eye, EyeOff, RotateCcw } from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  detailDefaults,
  resolveDetails,
  hasDetailEdits,
  type DetailChanges,
  type DetailKey,
  type DetailSettings,
} from "@/features/editor/details";

const sharpenKeys = ["sharpening", "radius", "detail", "masking"] as const;
const noiseKeys = [
  "luminanceNoise",
  "luminanceDetail",
  "luminanceContrast",
  "colorNoise",
  "colorDetail",
  "smoothness",
] as const;
const fields: Record<DetailKey, { label: string; description: string }> = {
  sharpening: {
    label: "锐化强度",
    description: "增强边缘反差。过高可能放大噪点或产生光晕，建议在原尺寸窗口判断。",
  },
  radius: {
    label: "半径",
    description: "以原片像素定义锐化范围。细小纹理使用较小半径，大轮廓可使用较大半径。",
  },
  detail: { label: "细节", description: "越高越强调细小纹理，也更容易增强噪声。" },
  masking: {
    label: "蒙版",
    description: "越高越集中锐化强边缘，保护平滑区域。按住 Option/Alt 拖动可查看黑白蒙版。",
  },
  luminanceNoise: { label: "明亮度", description: "减少亮暗颗粒。过高可能损失细纹理。" },
  luminanceDetail: { label: "细节保留", description: "越高越保护明亮度细节，但会保留更多噪声。" },
  luminanceContrast: { label: "对比度", description: "保护降噪区域的局部反差，过高可能残留斑驳。" },
  colorNoise: { label: "颜色", description: "减少彩色斑点，同时保留亮度结构。" },
  colorDetail: {
    label: "颜色细节",
    description: "越高越保护细小的颜色边界，但可能保留更多彩色噪点。",
  },
  smoothness: { label: "平滑度", description: "控制颜色降噪的空间平滑程度。" },
};
export function DetailPanel({
  values,
  inspecting = false,
  view = "sharpen",
  onInspectChange,
  onViewChange,
  onMaskPreviewChange,
  disabled = false,
  original = false,
  onChange,
  onPreview,
  onCopy,
  onPaste,
  canPaste = false,
}: {
  values: DetailSettings;
  inspecting?: boolean;
  view?: DetailView;
  onInspectChange?: (open: boolean) => void;
  onViewChange?: (view: DetailView) => void;
  onMaskPreviewChange?: (mask: boolean) => void;
  disabled?: boolean;
  original?: boolean;
  onChange: (changes: DetailChanges) => void;
  onPreview: (settings?: DetailSettings) => void;
  onCopy: (settings: DetailSettings) => void;
  onPaste: () => void;
  canPaste?: boolean;
}) {
  const translateUi = useUiText();
  const [copied, setCopied] = useState(false);
  const maskCallback = useRef(onMaskPreviewChange);
  maskCallback.current = onMaskPreviewChange;
  const details = resolveDetails(values);
  const controlsDisabled = disabled || !details.enabled;
  useEffect(() => {
    const stop = (e: KeyboardEvent) => {
      if (e.key === "Alt" || e.key === "Escape") maskCallback.current?.(false);
    };
    const clear = () => maskCallback.current?.(false);
    window.addEventListener("keyup", stop);
    window.addEventListener("blur", clear);
    window.addEventListener("pointerup", clear);
    return () => {
      window.removeEventListener("keyup", stop);
      window.removeEventListener("blur", clear);
      window.removeEventListener("pointerup", clear);
    };
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const commit = (patch: DetailChanges) => {
    maskCallback.current?.(false);
    onChange(patch);
  };
  const resetGroup = (keys: readonly DetailKey[]) =>
    commit({
      ...Object.fromEntries(keys.map((key) => [key, detailDefaults[key]])),
      [keys === sharpenKeys ? "sharpeningEnabled" : "noiseEnabled"]: true,
    });
  function field(key: DetailKey) {
    const config = fields[key];
    const inactive =
      key === "sharpening"
        ? !details.sharpeningEnabled
        : sharpenKeys.includes(key as (typeof sharpenKeys)[number])
          ? !details.sharpeningEnabled || details.sharpening === 0
          : !details.noiseEnabled ||
            (["luminanceDetail", "luminanceContrast"].includes(key) &&
              details.luminanceNoise === 0) ||
            (["colorDetail", "smoothness"].includes(key) && details.colorNoise === 0);
    return (
      <div
        key={key}
        title={translateUi(config.description)}
        onPointerDownCapture={(e) => {
          if (key === "masking" && e.altKey && !controlsDisabled && !inactive)
            maskCallback.current?.(true);
        }}
        onKeyDownCapture={(e) => {
          if (key === "masking" && e.altKey && !controlsDisabled && !inactive)
            maskCallback.current?.(true);
        }}
      >
        <AdjustmentSlider
          label={config.label}
          ariaLabel={
            key === "sharpening"
              ? translateUi("锐化强度")
              : key === "luminanceNoise"
                ? translateUi("明亮度降噪")
                : key === "colorNoise"
                  ? translateUi("颜色降噪")
                  : `${key.startsWith("luminance") ? translateUi("明亮度降噪") : key.startsWith("color") || key === "smoothness" ? translateUi("颜色降噪") : translateUi("锐化")} ${translateUi(config.label)}`
          }
          value={details[key]}
          min={key === "radius" ? 0.5 : 0}
          max={key === "radius" ? 3 : key === "sharpening" ? 150 : 100}
          step={key === "radius" ? 0.1 : 1}
          decimals={key === "radius" ? 1 : 0}
          unit={key === "radius" ? "px" : undefined}
          disabled={controlsDisabled || inactive}
          onChange={(value) => onPreview({ ...details, [key]: value })}
          onCommit={(value) => commit({ [key]: value })}
          onCancel={() => {
            onPreview();
            maskCallback.current?.(false);
          }}
          onReset={() => commit({ [key]: detailDefaults[key] })}
        />
        <p className="sr-only">{translateUi(config.description)}</p>
      </div>
    );
  }
  const groupToggle = (key: "sharpeningEnabled" | "noiseEnabled", title: string) => (
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-medium">{translateUi(title)}</span>
      <div className="flex items-center gap-0.5">
        <IconTooltip
          label={translateUi("{{v1}}{{v2}}，保留设置", [
            details[key] ? translateUi("停用") : translateUi("启用"),
            translateUi(title),
          ])}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={translateUi("启用{{v1}}", [translateUi(title)])}
            aria-pressed={details[key]}
            disabled={controlsDisabled}
            onClick={() => commit({ [key]: !details[key] })}
          >
            {details[key] ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
          </Button>
        </IconTooltip>
        <IconTooltip label={translateUi("重置{{v1}}", [translateUi(title)])}>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={translateUi("重置{{v1}}", [translateUi(title)])}
            disabled={controlsDisabled}
            onClick={() => resetGroup(key === "sharpeningEnabled" ? sharpenKeys : noiseKeys)}
          >
            <RotateCcw className="size-3" />
          </Button>
        </IconTooltip>
      </div>
    </div>
  );
  return (
    <AdjustmentSection
      title={translateUi("细节")}
      modified={hasDetailEdits(details)}
      onOpenChange={(next) => {
        if (!next) onInspectChange?.(false);
        if (!next) {
          onPreview();
          maskCallback.current?.(false);
        }
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-0.5">
          <IconTooltip
            label={
              details.enabled
                ? translateUi("停用全部细节处理，对比效果")
                : translateUi("启用细节处理")
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("启用细节处理")}
              aria-pressed={details.enabled}
              disabled={disabled}
              onClick={() => commit({ enabled: !details.enabled })}
            >
              {details.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip label={copied ? translateUi("已复制细节设置") : translateUi("复制细节设置")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("复制细节设置")}
              disabled={disabled}
              onClick={() => {
                onCopy({ ...details });
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("粘贴细节设置")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("粘贴细节设置")}
              disabled={disabled || !canPaste}
              onClick={() => {
                onPreview();
                onPaste();
              }}
            >
              <ClipboardPaste className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("重置全部细节")}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("重置全部细节")}
              disabled={disabled || !hasDetailEdits(details)}
              onClick={() => commit({ ...detailDefaults })}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <IconTooltip
          label={translateUi(
            "先降噪，再锐化。请在原尺寸窗口检查细纹理、皮肤、边缘光晕；主画布可能是缩小预览。",
          )}
          contentClassName="max-w-60 leading-5"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={translateUi("细节操作帮助")}
          >
            <CircleHelp className="size-3.5" />
          </Button>
        </IconTooltip>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={translateUi("在画布检查细节")}
        aria-pressed={inspecting}
        disabled={disabled || original}
        className="w-full gap-2 rounded-lg text-[11px] aria-pressed:bg-foreground/5"
        onClick={() => onInspectChange?.(!inspecting)}
      >
        <Crosshair className="size-3.5" />
        {inspecting ? translateUi("退出细节检查") : translateUi("在画布检查")}
        <span className="ml-auto text-[10px] text-muted-foreground">
          {inspecting ? "Esc" : "100%"}
        </span>
      </Button>
      <AdjustmentChoices
        compact
        label={translateUi("细节调整视图")}
        options={[
          { value: "sharpen", label: translateUi("锐化") },
          { value: "noise", label: translateUi("降噪") },
        ]}
        value={view}
        onChange={(next) => {
          onPreview();
          maskCallback.current?.(false);
          onViewChange?.(next as DetailView);
        }}
      />
      {view === "sharpen" ? (
        <div className="space-y-3">
          {groupToggle("sharpeningEnabled", translateUi("锐化"))}
          {sharpenKeys.map(field)}
        </div>
      ) : (
        <div className="space-y-3">
          {groupToggle("noiseEnabled", translateUi("降噪"))}
          <p className="text-[10px] font-medium text-muted-foreground">
            {translateUi("明亮度噪点")}
          </p>
          {noiseKeys.slice(0, 3).map(field)}
          <div className="border-t border-foreground/8 pt-3 text-[10px] font-medium text-muted-foreground">
            {translateUi("彩色噪点")}
          </div>
          {noiseKeys.slice(3).map(field)}
        </div>
      )}
      <p role="status" className="min-h-4 text-[10px] text-muted-foreground">
        {copied
          ? translateUi("已复制，可切换照片后粘贴")
          : !details.enabled
            ? translateUi("细节处理已停用，设置已保留")
            : translateUi("拖动实时预览，松开保存 · 双击参数名恢复默认")}
      </p>
    </AdjustmentSection>
  );
}
