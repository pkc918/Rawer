import { useRef } from "react";
import {
  Brush,
  Circle,
  CloudSun,
  Crosshair,
  Download,
  Image,
  Layers,
  LoaderCircle,
  Mountain,
  PersonStanding,
  Pipette,
  Square,
  Sun,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { MaskToolButton, MaskToolLabel } from "./MaskToolButton";
import type {
  MaskComponent,
  MaskTool,
  RangeMaskKind,
  SmartMaskKind,
} from "@/features/editor/masks";
import type { FieldTool } from "@/features/editor/use-mask-selection";
import type { useMaskWorkspace } from "@/features/editor/use-mask-workspace";

type Panel = ReturnType<typeof useMaskWorkspace>["panel"];

export const rangeTools = [
  { kind: "color", label: "颜色范围", Icon: Pipette },
  { kind: "luminance", label: "明亮度范围", Icon: Sun },
  { kind: "depth", label: "深度范围", Icon: Layers },
] satisfies { kind: RangeMaskKind; label: string; Icon: typeof Pipette }[];

const smartTools = [
  { kind: "subject", label: "主体", Icon: PersonStanding },
  { kind: "sky", label: "天空", Icon: CloudSun },
  { kind: "background", label: "背景", Icon: Image },
  { kind: "landscape", label: "风景", Icon: Mountain },
  { kind: "object", label: "物体", Icon: Crosshair },
  { kind: "people", label: "人物", Icon: UsersRound },
] satisfies { kind: SmartMaskKind; label: string; Icon: typeof Pipette }[];

const manualTools = [
  { kind: "brush", label: "画笔", Icon: Brush },
  { kind: "linear", label: "线性渐变", Icon: Square },
  { kind: "radial", label: "径向渐变", Icon: Circle },
] satisfies { kind: MaskTool; label: string; Icon: typeof Brush }[];

const creationTools = [...smartTools, ...rangeTools, ...manualTools];

export function maskComponentTool(component: MaskComponent) {
  const kind =
    component.kind === "range" || component.kind === "smart" ? component.source : component.kind;
  const option = creationTools.find((tool) => tool.kind === kind)!;
  return {
    ...option,
    label: component.kind === "smart" ? (component.label ?? option.label) : option.label,
  };
}

export function MaskSelectionTools({
  panel,
  disabled,
  atLimit,
  atPointLimit,
  onSelectManual,
}: {
  panel: Panel;
  disabled: boolean;
  atLimit: boolean;
  atPointLimit: boolean;
  onSelectManual: (tool: MaskTool) => void;
}) {
  const current =
    panel.intent?.action === "new"
      ? panel.intent.tool
      : (panel.fields.waiting?.request.tool ?? panel.fields.working);
  return (
    <div role="group" aria-label="新建蒙版工具" className="grid grid-cols-4 gap-x-1 gap-y-1.5">
      {creationTools.map(({ kind, label, Icon }) => {
        const manual = kind === "brush" || kind === "linear" || kind === "radial";
        const smart = smartTools.some((tool) => tool.kind === kind);
        const unavailable = manual
          ? kind === "brush" && atPointLimit
          : (smart && panel.fields.modelStatus !== "ready") || Boolean(panel.fields.working);
        return (
          <MaskToolLabel key={kind} label={label}>
            <MaskToolButton
              aria-label={label}
              aria-pressed={current === kind}
              disabled={disabled || atLimit || unavailable}
              onClick={() => (manual ? onSelectManual(kind) : panel.requestField(kind))}
            >
              <Icon aria-hidden="true" />
            </MaskToolButton>
          </MaskToolLabel>
        );
      })}
    </div>
  );
}

export function MaskModelNotice({ panel, disabled }: { panel: Panel; disabled: boolean }) {
  const { modelStatus, modelError, installModel } = panel.fields;
  if (modelStatus === "ready") return null;
  const installing = modelStatus === "installing";
  const checking = modelStatus === "checking";
  return (
    <div
      role="region"
      aria-label="DeepLab 模型"
      className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/65 px-3 py-2.5 dark:bg-white/[0.04]"
    >
      <div className="min-w-0 space-y-0.5" role="status">
        <p className="text-[11px] font-medium">
          {checking ? "正在检查 DeepLab 模型…" : "智能选区需要 DeepLab 本地模型"}
        </p>
        {!checking && (
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            {modelError ?? "约 9 MB，安装后可在本机识别照片。"}
          </p>
        )}
      </div>
      {!checking && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="shrink-0 gap-1 px-2 text-[10px]"
          disabled={disabled || installing}
          onClick={installModel}
        >
          {installing ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Download className="size-3.5" />
          )}
          {installing ? "正在安装…" : "下载并安装"}
        </Button>
      )}
    </div>
  );
}

export function MaskSelectionStatus({ panel }: { panel: Panel }) {
  const { waiting, working, message, cancel, importDepth, toggleChoice, applyChoices } =
    panel.fields;
  const input = useRef<HTMLInputElement>(null);
  if (!waiting && !working && !message) return null;
  const rangeTool = (tool: FieldTool) => rangeTools.some(({ kind }) => kind === tool);
  return (
    <div className="space-y-2 rounded-lg bg-foreground/[0.035] p-2 text-[11px]">
      {working && (
        <p role="status" className="text-muted-foreground">
          {rangeTool(working) ? "正在生成范围选区…" : "正在分析照片…"}
        </p>
      )}
      {message && (
        <p role="status" className="text-muted-foreground">
          {message}
        </p>
      )}
      {waiting?.type === "point" && !working && (
        <p className="text-muted-foreground">
          {waiting.request.tool === "object"
            ? "在照片上点选要调整的物体。"
            : "在照片上点选要匹配的颜色。"}
        </p>
      )}
      {waiting?.type === "depth" && !working && (
        <>
          <p className="text-muted-foreground">导入与照片对齐的灰度深度图，黑色近，白色远。</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => input.current?.click()}
          >
            导入深度图
          </Button>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="导入蒙版深度图"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) importDepth(file);
            }}
          />
        </>
      )}
      {waiting?.type === "choices" && !working && (
        <>
          <ul className="grid grid-cols-2 gap-x-2 gap-y-1.5">
            {waiting.choices.map(({ label }, index) => (
              <li key={label}>
                <label className="flex items-center gap-1.5">
                  <Checkbox
                    checked={waiting.picked.includes(index)}
                    onCheckedChange={() => toggleChoice(index)}
                  />
                  {label}
                </label>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!waiting.picked.length}
            onClick={applyChoices}
          >
            创建选区
          </Button>
        </>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(!waiting && !working && "hidden")}
        onClick={cancel}
      >
        取消
      </Button>
    </div>
  );
}

export function MaskRangeControls({ panel, disabled }: { panel: Panel; disabled: boolean }) {
  const { selected, range } = panel;
  if (!selected || !range) return null;
  const { component, index } = range;
  return (
    <section
      aria-label={maskComponentTool(component).label}
      className="space-y-2 rounded-lg bg-foreground/[0.035] p-2"
    >
      <h4 className="text-[11px] font-medium">{maskComponentTool(component).label}</h4>
      {component.source === "color" ? (
        <>
          <AdjustmentSlider
            label="颜色容差"
            min={0}
            max={100}
            value={Math.round((1 - component.min) * 100)}
            onChange={(value) => panel.changeRange({ min: 1 - value / 100 })}
            disabled={disabled}
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => {
              panel.requestField("color", {
                action: "replace",
                maskId: selected.id,
                index,
                component,
              });
            }}
          >
            <Pipette /> 重新取色
          </Button>
        </>
      ) : (
        <>
          <AdjustmentSlider
            label={component.source === "depth" ? "近端" : "亮度下限"}
            min={0}
            max={100}
            value={Math.round(component.min * 100)}
            disabled={disabled}
            onChange={(value) => panel.changeRange({ min: Math.min(value / 100, component.max) })}
          />
          <AdjustmentSlider
            label={component.source === "depth" ? "远端" : "亮度上限"}
            min={0}
            max={100}
            value={Math.round(component.max * 100)}
            disabled={disabled}
            onChange={(value) => panel.changeRange({ max: Math.max(value / 100, component.min) })}
          />
        </>
      )}
      <AdjustmentSlider
        label="范围过渡"
        min={0}
        max={100}
        value={Math.round(component.feather * 100)}
        onChange={(value) => panel.changeRange({ feather: value / 100 })}
        disabled={disabled}
      />
    </section>
  );
}
