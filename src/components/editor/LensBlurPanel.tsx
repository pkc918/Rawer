import { useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  CircleDot,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Focus,
  Layers,
  Paintbrush,
  Pentagon,
  RotateCcw,
  ScanLine,
  Upload,
} from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentToggle } from "@/components/editor/AdjustmentToggle";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import {
  previewDepthGrid,
  hasLensBlurEdits,
  lensBlurDefaults,
  resolveLensBlur,
  type LensBlurChanges,
  type LensBlurSettings,
  type LensBlurTool,
} from "@/features/editor/lens-blur";

const shapes = [
  { value: "circle", label: "圆形", Icon: Circle },
  { value: "bubble", label: "气泡", Icon: CircleDot },
  { value: "pentagon", label: "五叶", Icon: Pentagon },
  { value: "ring", label: "圆环", Icon: CircleDot },
  { value: "anamorphic", label: "椭圆", Icon: Circle },
] as const;
export type LensBlurWorkspace = {
  tool?: LensBlurTool;
  depth: boolean;
  size: number;
  feather: number;
};
export function LensBlurPanel({
  values,
  disabled = false,
  onChange,
  onPreview,
  onCopy,
  onPaste,
  canPaste = false,
  aspect = 1,
  painting = false,
  workspace,
  onWorkspaceChange,
}: {
  values: LensBlurSettings;
  disabled?: boolean;
  onChange: (changes: LensBlurChanges) => void;
  onPreview: (settings?: LensBlurSettings) => void;
  onCopy: (settings: LensBlurSettings) => void;
  onPaste: () => void;
  canPaste?: boolean;
  aspect?: number;
  painting?: boolean;
  workspace: LensBlurWorkspace;
  onWorkspaceChange: (patch: Partial<LensBlurWorkspace>) => void;
}) {
  const p = resolveLensBlur(values);
  const inactive = disabled || !p.enabled;
  const fullFocus = p.focusNear === 0 && p.focusFar === 100;
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [comparing, setComparing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true),
    locked = useRef(disabled);
  locked.current = disabled;
  const clear = useRef(onPreview);
  clear.current = onPreview;
  const release = useRef(onWorkspaceChange);
  release.current = onWorkspaceChange;
  const rangeCancelled = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clear.current();
      release.current({ tool: undefined, depth: false });
    };
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    if (!comparing) return;
    const stop = () => {
      setComparing(false);
      clear.current();
    };
    window.addEventListener("blur", stop);
    return () => window.removeEventListener("blur", stop);
  }, [comparing]);
  const histogramSettings = useRef(values);
  if (!painting) histogramSettings.current = values;
  const histogram = useMemo(() => {
    const grid = previewDepthGrid(resolveLensBlur(histogramSettings.current), aspect);
    const bins = Array.from({ length: 40 }, () => 0);
    for (const depth of grid.values) bins[Math.min(39, Math.floor(depth * 40))]++;
    const max = Math.max(1, ...bins);
    return bins.map((count) => Math.max(3, Math.sqrt(count / max) * 100));
  }, [histogramSettings.current, aspect]);
  function commit(patch: LensBlurChanges) {
    setError("");
    onPreview();
    onChange(patch);
    const next = { ...p, ...patch };
    if (workspace.tool === "blur" && next.focusNear === 0 && next.focusFar === 100)
      onWorkspaceChange({ tool: undefined });
  }
  function field(
    key:
      | "amount"
      | "transition"
      | "rotation"
      | "boost"
      | "threshold"
      | "catEye"
      | "angle"
      | "centerX"
      | "centerY",
    label: string,
    off = false,
  ) {
    const angle = key === "rotation" || key === "angle";
    return (
      <AdjustmentSlider
        label={label}
        ariaLabel={`镜头模糊${label}`}
        value={p[key]}
        min={angle ? -180 : 0}
        max={angle ? 180 : 100}
        unit={angle ? "°" : undefined}
        disabled={inactive || off}
        onChange={(value) => onPreview({ ...p, [key]: value })}
        onCommit={(value) => commit({ [key]: value })}
        onCancel={() => onPreview()}
        onReset={() => commit({ [key]: lensBlurDefaults[key] })}
      />
    );
  }
  const endComparison = () => {
    setComparing(false);
    onPreview();
  };
  return (
    <AdjustmentSection
      title="镜头模糊"
      modified={hasLensBlurEdits(p)}
      onOpenChange={(open) => {
        if (!open) {
          onPreview();
          onWorkspaceChange({ tool: undefined, depth: false });
        }
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5">
          <IconTooltip label={p.enabled ? "停用镜头模糊，保留设置" : "启用镜头模糊"}>
            <Button
              variant="ghost"
              size="icon-xs"
              className="rounded-full"
              aria-label="启用镜头模糊"
              aria-pressed={p.enabled}
              disabled={disabled}
              onClick={() => {
                commit({ enabled: !p.enabled });
                if (p.enabled) onWorkspaceChange({ tool: undefined, depth: false });
              }}
            >
              {p.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip label={copied ? "已复制镜头模糊设置" : "复制设置（包括深度图与修正）"}>
            <Button
              variant="ghost"
              size="icon-xs"
              className="rounded-full"
              aria-label="复制镜头模糊设置"
              disabled={disabled}
              onClick={() => {
                onCopy(structuredClone(p));
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label="粘贴镜头模糊设置">
            <Button
              variant="ghost"
              size="icon-xs"
              className="rounded-full"
              aria-label="粘贴镜头模糊设置"
              disabled={disabled || !canPaste}
              onClick={() => {
                onWorkspaceChange({ tool: undefined });
                onPaste();
              }}
            >
              <ClipboardPaste className="size-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label="重置镜头模糊设置">
            <Button
              variant="ghost"
              size="icon-xs"
              className="rounded-full"
              aria-label="重置镜头模糊设置"
              disabled={disabled}
              onClick={() => {
                commit({ ...lensBlurDefaults, depthMap: undefined, strokes: [] });
                onWorkspaceChange({ tool: undefined, depth: false });
              }}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
        <Button
          variant="ghost"
          size="xs"
          className="rounded-full text-[10px]"
          aria-label="按住对比镜头模糊效果"
          disabled={disabled || (!p.enabled && !comparing)}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setComparing(true);
            onPreview({ ...p, enabled: false });
          }}
          onPointerUp={endComparison}
          onPointerCancel={endComparison}
          onLostPointerCapture={endComparison}
          onKeyDown={(event) => {
            if ([" ", "Enter"].includes(event.key)) {
              event.preventDefault();
              setComparing(true);
              onPreview({ ...p, enabled: false });
            }
          }}
          onKeyUp={(event) => {
            if ([" ", "Enter"].includes(event.key)) endComparison();
          }}
          onBlur={endComparison}
        >
          按住对比
        </Button>
      </div>
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        用深度控制清晰区域，让前景与背景自然虚化。
      </p>
      {field("amount", "模糊量")}
      <div className="space-y-3 border-t border-border/60 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium">深度与对焦</span>
          <Button
            variant="ghost"
            size="xs"
            disabled={inactive}
            aria-label="显示镜头模糊深度图"
            aria-pressed={workspace.depth}
            className="rounded-full text-[10px] aria-pressed:bg-foreground/5"
            onClick={() => onWorkspaceChange({ depth: !workspace.depth })}
          >
            <Layers className="size-3" />
            深度图
          </Button>
        </div>
        <AdjustmentChoices
          compact
          label="镜头模糊深度来源"
          value={p.source}
          disabled={inactive}
          options={[
            { value: "radial", label: "径向" },
            { value: "linear", label: "线性" },
            ...(p.depthMap ? [{ value: "map", label: "深度图" }] : []),
          ]}
          onChange={(source) => {
            commit({
              source: source as LensBlurSettings["source"],
              strokes: [],
              focusNear: source === "linear" ? 40 : 0,
              focusFar: source === "linear" ? 60 : 20,
            });
            onWorkspaceChange({ tool: undefined });
          }}
        />
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          {p.source === "map"
            ? "使用导入的灰度深度图：黑色近，白色远。可用画笔修正。"
            : p.source === "radial"
              ? "手动径向深度。点击照片定位中心；不进行主体自动识别。"
              : "手动线性深度。适合地面渐变与移轴效果，可调整方向。"}
        </p>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={inactive}
            aria-pressed={workspace.tool === "point"}
            onClick={() =>
              onWorkspaceChange({ tool: workspace.tool === "point" ? undefined : "point" })
            }
            className="min-w-0 flex-1 gap-1.5 rounded-full text-[11px] aria-pressed:bg-foreground/5"
          >
            <Focus className="size-3" />
            {p.source === "radial" ? "定位焦点" : "取样对焦"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={inactive || importing}
            onClick={() => input.current?.click()}
            className="min-w-0 flex-1 gap-1.5 rounded-full text-[11px]"
          >
            <Upload className="size-3" />
            {importing ? "正在导入…" : "导入深度图"}
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="导入镜头模糊深度图"
          className="hidden"
          disabled={inactive || importing}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const url = URL.createObjectURL(file);
            setImporting(true);
            setError("");
            try {
              if (file.size > 12 * 1024 * 1024) throw new Error("请选择小于 12 MB 的灰度深度图");
              const image = new Image();
              image.src = url;
              await image.decode();
              if (image.naturalWidth * image.naturalHeight > 50_000_000)
                throw new Error("深度图尺寸过大，请缩小后导入");
              const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
              const canvas = document.createElement("canvas");
              canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
              canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
              const ctx = canvas.getContext("2d");
              if (!ctx) throw new Error("无法读取深度图");
              ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
              const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
              const values = Array.from({ length: canvas.width * canvas.height }, (_, i) =>
                Number(
                  (
                    (pixels[i * 4] * 0.2126 +
                      pixels[i * 4 + 1] * 0.7152 +
                      pixels[i * 4 + 2] * 0.0722) /
                    255
                  ).toFixed(4),
                ),
              );
              if (alive.current && !locked.current) {
                commit({
                  source: "map",
                  depthMap: { width: canvas.width, height: canvas.height, values },
                  strokes: [],
                  invert: false,
                });
                onWorkspaceChange({ depth: true, tool: undefined });
              }
            } catch (cause) {
              if (alive.current)
                setError(cause instanceof Error ? cause.message : "无法读取深度图");
            } finally {
              URL.revokeObjectURL(url);
              if (alive.current) setImporting(false);
            }
          }}
        />
        {field("centerX", "焦点横向位置", p.source === "map")}
        {field("centerY", "焦点纵向位置", p.source === "map")}
        {p.source === "linear" && field("angle", "深度方向")}
        <div
          className={cn(
            "space-y-2 rounded-lg bg-foreground/[0.025] p-2.5",
            inactive && "opacity-40",
          )}
        >
          <div className="flex items-center justify-between text-[11px]">
            <span>对焦范围</span>
            <span className="text-muted-foreground tabular-nums">
              {Math.round(p.focusNear)}–{Math.round(p.focusFar)}
            </span>
          </div>
          <div
            className="relative h-10 overflow-hidden rounded-lg bg-gradient-to-r from-amber-500/15 via-cyan-500/15 to-violet-500/20"
            aria-hidden="true"
          >
            <div className="absolute inset-0 flex items-end gap-px px-1 pt-1">
              {histogram.map((height, i) => (
                <span
                  key={i}
                  className="flex-1 rounded-t-sm bg-foreground/20"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
            <div
              className="absolute inset-y-0 rounded-md border border-cyan-400/70 bg-cyan-400/20"
              style={{ left: `${p.focusNear}%`, width: `${p.focusFar - p.focusNear}%` }}
            />
          </div>
          <Slider
            aria-label="镜头模糊对焦范围"
            thumbLabels={["近端焦点", "远端焦点"]}
            disabled={inactive}
            value={[p.focusNear, p.focusFar]}
            onReset={() =>
              commit({ focusNear: lensBlurDefaults.focusNear, focusFar: lensBlurDefaults.focusFar })
            }
            min={0}
            max={100}
            minStepsBetweenThumbs={1}
            onPointerDownCapture={() => {
              rangeCancelled.current = false;
            }}
            onValueChange={([focusNear, focusFar]) => {
              if (!rangeCancelled.current) onPreview({ ...p, focusNear, focusFar });
            }}
            onValueCommit={([focusNear, focusFar]) => {
              if (!rangeCancelled.current) commit({ focusNear, focusFar });
            }}
            onPointerCancel={() => {
              rangeCancelled.current = true;
              onPreview();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                rangeCancelled.current = true;
                onPreview();
              } else rangeCancelled.current = false;
            }}
            className="h-4 [&_[data-slot=slider-range]]:bg-cyan-500/40 [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:rounded-[3px] [&_[data-slot=slider-thumb]]:border-foreground/30 [&_[data-slot=slider-thumb]]:bg-zinc-50 [&_[data-slot=slider-track]]:h-1"
          />
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>近景</span>
            <span className="text-cyan-600 dark:text-cyan-400">青色为清晰区域</span>
            <span>远景</span>
          </div>
        </div>
        {field("transition", "景深过渡")}
        <AdjustmentToggle
          label="反转深度"
          checked={p.invert}
          disabled={inactive}
          onChange={(invert) => commit({ invert })}
        />
      </div>
      <div className="space-y-3 border-t border-border/60 pt-3">
        <p className="text-[11px] font-medium">散景</p>
        <div
          role="group"
          aria-label="散景形状"
          className={cn(
            "grid grid-cols-5 gap-1 rounded-full bg-foreground/[0.04] p-1",
            inactive && "opacity-40",
          )}
        >
          {shapes.map(({ value, label, Icon }) => (
            <IconTooltip key={value} label={`${label}散景`} className="justify-center">
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-full text-muted-foreground aria-pressed:bg-background/90 aria-pressed:text-foreground aria-pressed:shadow-xs dark:aria-pressed:bg-white/10"
                aria-label={`${label}散景`}
                aria-pressed={p.shape === value}
                disabled={inactive}
                onClick={() => commit({ shape: value })}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "size-4",
                    value === "anamorphic" && "scale-x-125 scale-y-75",
                    value === "ring" && "stroke-[3]",
                  )}
                  strokeWidth={1.5}
                />
              </Button>
            </IconTooltip>
          ))}
        </div>
        {field("boost", "高光增强")}
        {field("threshold", "高光阈值", p.boost === 0)}
        {field("catEye", "猫眼效果")}
        {field("rotation", "光圈旋转", p.shape !== "pentagon" && p.shape !== "anamorphic")}
      </div>
      <div className="space-y-3 border-t border-border/60 pt-3">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-medium">局部深度修正</p>
          <Button
            variant="ghost"
            size="xs"
            className="rounded-full text-[10px]"
            disabled={inactive || !p.strokes.length}
            onClick={() => commit({ strokes: [] })}
          >
            清除修正
          </Button>
        </div>
        <div className="flex gap-1.5">
          {(["focus", "blur"] as const).map((tool) => (
            <Button
              key={tool}
              variant="outline"
              size="sm"
              className="min-w-0 flex-1 gap-1.5 rounded-full text-[11px] aria-pressed:bg-foreground/5"
              aria-pressed={workspace.tool === tool}
              disabled={inactive || p.strokes.length >= 64 || (tool === "blur" && fullFocus)}
              onClick={() =>
                onWorkspaceChange({ tool: workspace.tool === tool ? undefined : tool })
              }
            >
              {tool === "focus" ? (
                <Paintbrush className="size-3" />
              ) : (
                <ScanLine className="size-3" />
              )}
              {tool === "focus" ? "涂抹清晰" : "涂抹模糊"}
            </Button>
          ))}
        </div>
        {(workspace.tool === "focus" || workspace.tool === "blur") && (
          <>
            <AdjustmentSlider
              label="画笔大小"
              min={1}
              max={100}
              value={workspace.size}
              disabled={inactive}
              unit="%"
              onChange={(size) => onWorkspaceChange({ size })}
              onReset={() => onWorkspaceChange({ size: 12 })}
            />
            <AdjustmentSlider
              label="画笔羽化"
              min={0}
              max={100}
              value={workspace.feather}
              disabled={inactive}
              onChange={(feather) => onWorkspaceChange({ feather })}
              onReset={() => onWorkspaceChange({ feather: 70 })}
            />
          </>
        )}
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          {fullFocus
            ? "所有深度均在对焦范围内，缩小对焦范围后可涂抹模糊。"
            : workspace.tool
              ? "在照片上操作，Esc 退出工具；空格或鼠标中键平移。"
              : "修正误判的清晰与模糊区域，每笔支持撤销。"}
          {p.strokes.length >= 64 && " 已达到 64 笔上限，可撤销或清除修正。"}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-[10px] text-destructive">
          {error}
        </p>
      )}
    </AdjustmentSection>
  );
}
