import { uiMessage, useUiText } from "@/i18n/uiText";
import { useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Grid2X2,
  Pipette,
  RotateCcw,
  Upload,
} from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentToggle } from "@/components/editor/AdjustmentToggle";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  findLensProfile,
  lensProfileKey,
  mergeLensProfiles,
  parseLensProfiles,
  readLensProfiles,
  saveLensProfiles,
} from "@/features/editor/lens-profiles";
import {
  hasOpticsEdits,
  matchesLens,
  opticsDefaults,
  opticsLimits,
  resolveOptics,
  type OpticsChanges,
  type OpticsKey,
  type OpticsSettings,
} from "@/features/editor/optics";
import type { PhotoMetadata } from "@/features/editor/photo-metadata";

export function OpticsPanel({
  values,
  metadata,
  disabled = false,
  onChange,
  onPreview,
  onCopy,
  onPaste,
  canPaste = false,
  grid = false,
  onGridChange,
  sampleTarget,
  onSampleTargetChange,
  canSample = false,
}: {
  values: OpticsSettings;
  metadata?: PhotoMetadata;
  disabled?: boolean;
  onChange: (changes: OpticsChanges) => void;
  onPreview: (settings?: OpticsSettings) => void;
  onCopy: (settings: OpticsSettings) => void;
  onPaste: () => void;
  canPaste?: boolean;
  grid?: boolean;
  onGridChange: (grid: boolean) => void;
  sampleTarget?: "purple" | "green";
  onSampleTargetChange: (target?: "purple" | "green") => void;
  canSample?: boolean;
}) {
  const translateUi = useUiText();
  const p = resolveOptics(values);
  const [tab, setTab] = useState("manual");
  const [profiles, setProfiles] = useState(readLensProfiles);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [comparing, setComparing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const locked = useRef(disabled);
  locked.current = disabled;
  const clear = useRef(onPreview);
  clear.current = onPreview;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const endComparison = () => {
    setComparing(false);
    onPreview();
  };
  useEffect(() => {
    if (!comparing) return;
    const stop = () => {
      setComparing(false);
      clear.current();
    };
    window.addEventListener("blur", stop);
    return () => window.removeEventListener("blur", stop);
  }, [comparing]);
  const available = mergeLensProfiles(profiles, p.profile ? [p.profile] : []);
  const matched = findLensProfile(available, metadata);
  const inactive = disabled || !p.enabled;
  const commit = (patch: OpticsChanges) => {
    onPreview();
    onSampleTargetChange();
    onChange(patch);
  };
  function field(key: OpticsKey, label: string, description: string, off = false) {
    const [min, max] = opticsLimits[key];
    return (
      <div title={description}>
        <AdjustmentSlider
          label={label}
          ariaLabel={translateUi("光学{{v1}}", [label])}
          value={p[key]}
          min={min}
          max={max}
          centered={min < 0}
          unit={
            key.endsWith("Hue") || key.endsWith("Range")
              ? "°"
              : key.endsWith("Amount") && (key === "distortionAmount" || key === "vignetteAmount")
                ? "%"
                : undefined
          }
          disabled={inactive || off}
          onChange={(value) => onPreview({ ...p, [key]: value })}
          onCommit={(value) => commit({ [key]: value })}
          onCancel={() => onPreview()}
          onReset={() => commit({ [key]: opticsDefaults[key] })}
        />
      </div>
    );
  }
  return (
    <AdjustmentSection
      title={translateUi("光学")}
      modified={hasOpticsEdits(p)}
      onOpenChange={(open) => {
        if (!open) {
          onPreview();
          onGridChange(false);
          onSampleTargetChange();
        }
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5">
          <IconTooltip
            label={p.enabled ? translateUi("停用光学校正，保留设置") : translateUi("启用光学校正")}
          >
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("启用光学校正")}
              aria-pressed={p.enabled}
              disabled={disabled}
              onClick={() => commit({ enabled: !p.enabled })}
            >
              {p.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip label={copied ? translateUi("已复制光学设置") : translateUi("复制光学设置")}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("复制光学设置")}
              disabled={disabled}
              onClick={() => {
                onCopy(structuredClone(p));
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("粘贴光学设置")}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("粘贴光学设置")}
              disabled={disabled || !canPaste}
              onClick={onPaste}
            >
              <ClipboardPaste className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("重置光学设置")}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("重置光学设置")}
              disabled={disabled}
              onClick={() => commit({ ...opticsDefaults, profile: undefined })}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <div className="flex items-center gap-0.5">
          <IconTooltip label={translateUi("显示畸变参考网格")}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("显示光学参考网格")}
              aria-pressed={grid}
              disabled={disabled}
              onClick={() => onGridChange(!grid)}
            >
              <Grid2X2 className="size-3.5" />
            </Button>
          </IconTooltip>
          <Button
            variant="ghost"
            size="xs"
            className="text-[10px]"
            disabled={disabled || (!p.enabled && !comparing)}
            aria-label={translateUi("按住对比光学效果")}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setComparing(true);
              onPreview({ ...p, enabled: false });
            }}
            onPointerUp={endComparison}
            onPointerCancel={endComparison}
            onLostPointerCapture={endComparison}
            onKeyDown={(e) => {
              if ([" ", "Enter"].includes(e.key)) {
                e.preventDefault();
                setComparing(true);
                onPreview({ ...p, enabled: false });
              }
            }}
            onKeyUp={(e) => {
              if ([" ", "Enter"].includes(e.key)) endComparison();
            }}
            onBlur={endComparison}
          >
            {translateUi("按住对比")}
          </Button>
        </div>
      </div>
      <AdjustmentToggle
        label={translateUi("移除色差")}
        checked={p.removeAberration}
        disabled={inactive}
        onChange={(removeAberration) => commit({ removeAberration })}
      />
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        {translateUi("自动估计红、蓝通道的边缘偏移，建议放大检查。")}
      </p>
      <AdjustmentChoices
        label={translateUi("光学校正模式")}
        options={[
          { value: "profile", label: translateUi("镜头配置") },
          { value: "manual", label: translateUi("手动") },
          { value: "defringe", label: translateUi("去边") },
        ]}
        value={tab}
        onChange={(value) => {
          setTab(value);
          onPreview();
          onSampleTargetChange();
        }}
      />
      {tab === "profile" && (
        <div className="space-y-3">
          <div className="rounded-lg bg-foreground/[0.035] p-2 text-[10px] leading-relaxed">
            <p className="break-words text-foreground/85">
              {metadata?.lensModel ?? translateUi("未识别镜头型号")}
            </p>
            <p className="text-muted-foreground">
              {p.profile
                ? matchesLens(p.profile, metadata)
                  ? translateUi("镜头配置已匹配")
                  : translateUi("使用手动选择的镜头配置")
                : matched
                  ? translateUi("找到匹配配置，启用后应用")
                  : translateUi("未找到匹配配置，可导入配置或使用手动调整")}
            </p>
          </div>
          <AdjustmentToggle
            label={translateUi("启用镜头配置校正")}
            checked={p.profileEnabled}
            disabled={inactive || (!p.profile && !matched)}
            onChange={(profileEnabled) => commit({ profileEnabled, profile: p.profile ?? matched })}
          />
          <Select
            value={p.profile ? lensProfileKey(p.profile) : "none"}
            disabled={inactive || !available.length}
            onValueChange={(value) =>
              commit({
                profile: available.find((item) => lensProfileKey(item) === value),
                profileEnabled: value !== "none",
              })
            }
          >
            <SelectTrigger
              aria-label={translateUi("镜头校正配置")}
              className="h-8 w-full text-[11px]"
            >
              <SelectValue placeholder={translateUi("选择镜头配置")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{translateUi("不使用配置")}</SelectItem>
              {available.map((item) => (
                <SelectItem key={lensProfileKey(item)} value={lensProfileKey(item)}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label={translateUi("导入镜头配置文件")}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 512_000) throw new Error("镜头配置文件不能超过 500 KB");
                const imported = parseLensProfiles(await file.text());
                if (!alive.current || locked.current) return;
                const next = mergeLensProfiles(profiles, imported);
                setProfiles(next);
                setError("");
                try {
                  saveLensProfiles(next);
                } catch {
                  setError("配置已载入，本次无法保存到配置库");
                }
                const selected =
                  findLensProfile(imported, metadata) ??
                  (imported.length === 1 ? imported[0] : undefined);
                if (selected) commit({ profile: selected, profileEnabled: true });
              } catch (cause) {
                if (alive.current)
                  setError(
                    cause instanceof SyntaxError
                      ? "无法读取此镜头配置，请选择有效的配置文件"
                      : String(cause instanceof Error ? cause.message : cause),
                  );
              }
            }}
          />
          <Button
            variant="outline"
            size="xs"
            disabled={inactive}
            onClick={() => input.current?.click()}
            className="w-full"
          >
            <Upload className="size-3" />
            {translateUi("导入镜头配置")}
          </Button>
          {error && (
            <p role="alert" className="text-[10px] text-destructive">
              {uiMessage(error)}
            </p>
          )}
          {field(
            "distortionAmount",
            translateUi("畸变校正强度"),
            translateUi("100% 完整应用镜头配置中的畸变校正。"),
            !p.profileEnabled,
          )}
          {field(
            "vignetteAmount",
            translateUi("暗角补偿强度"),
            translateUi("100% 完整应用镜头配置中的暗角补偿。"),
            !p.profileEnabled,
          )}
        </div>
      )}
      {tab === "manual" && (
        <div className="space-y-3">
          {field(
            "distortion",
            translateUi("畸变"),
            translateUi("向右修正桶形畸变，向左修正枕形畸变。可显示参考网格辅助判断。"),
          )}
          {field(
            "vignette",
            translateUi("暗角补偿"),
            translateUi("补偿镜头边角变暗；独立于效果面板的风格晕影。"),
          )}
          {field(
            "midpoint",
            translateUi("暗角中点"),
            translateUi("数值越大，暗角补偿越集中在边角。"),
            p.vignette === 0,
          )}
          <div className="space-y-3 border-t border-border/60 pt-3">
            <p className="text-[10px] font-medium text-muted-foreground">
              {translateUi("色差微调")}
            </p>
            {field(
              "red",
              translateUi("红／青偏移"),
              translateUi("手动对齐红色通道与绿色通道的边缘。"),
            )}
            {field(
              "blue",
              translateUi("蓝／黄偏移"),
              translateUi("手动对齐蓝色通道与绿色通道的边缘。"),
            )}
          </div>
        </div>
      )}
      {tab === "defringe" && (
        <div className="space-y-3">
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            {translateUi("仅在边缘减弱指定颜色。过强可能影响真实的紫色或绿色边缘。")}
          </p>
          {(["purple", "green"] as const).map((color) => (
            <div key={color} className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium">
                  {color === "purple" ? translateUi("紫边") : translateUi("绿边")}
                </span>
                <IconTooltip label={translateUi("从照片边缘取色，Esc 退出")}>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={
                      color === "purple" ? translateUi("紫边取色") : translateUi("绿边取色")
                    }
                    aria-pressed={sampleTarget === color}
                    disabled={inactive || !canSample}
                    onClick={() => onSampleTargetChange(sampleTarget === color ? undefined : color)}
                  >
                    <Pipette className="size-3.5" />
                  </Button>
                </IconTooltip>
              </div>
              {field(
                `${color}Amount`,
                color === "purple" ? translateUi("紫边强度") : translateUi("绿边强度"),
                translateUi("减少指定色相的边缘色彩。"),
              )}
              {field(
                `${color}Hue`,
                color === "purple" ? translateUi("紫边色相") : translateUi("绿边色相"),
                translateUi("设置需要移除的颜色中心。"),
                p[`${color}Amount`] === 0,
              )}
              {field(
                `${color}Range`,
                color === "purple" ? translateUi("紫边范围") : translateUi("绿边范围"),
                translateUi("数值越大，去边影响的颜色范围越宽。"),
                p[`${color}Amount`] === 0,
              )}
            </div>
          ))}
          {sampleTarget && (
            <p role="status" className="text-[10px] text-primary">
              {translateUi(
                sampleTarget === "purple"
                  ? "点击照片上的紫色边缘取色，Esc 退出。"
                  : "点击照片上的绿色边缘取色，Esc 退出。",
              )}
            </p>
          )}
        </div>
      )}
      <AdjustmentToggle
        label={translateUi("约束裁剪")}
        checked={p.constrainCrop}
        disabled={inactive}
        onChange={(constrainCrop) => commit({ constrainCrop })}
      />
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        {translateUi("自动缩放以避免校正后的黑边，输出尺寸保持不变。")}
      </p>
    </AdjustmentSection>
  );
}
