import { uiMessage, useUiText } from "@/i18n/uiText";
import { useRef } from "react";
import {
  Brush,
  Check,
  Circle,
  CircleAlert,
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
  Upload,
  UsersRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { cn } from "@/lib/utils";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { MaskToolButton, MaskToolLabel } from "./MaskToolButton";
import type {
  MaskComponent,
  MaskTool,
  RangeMaskKind,
  SmartMaskKind,
} from "@/features/editor/masks";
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
const manualPrompts = {
  brush: "在照片上涂抹选区。",
  linear: "从效果最强处拖到效果消失处。",
  radial: "在照片上拖出椭圆选区。",
} satisfies Record<MaskTool, string>;
const editTitles = { add: "添加选区", subtract: "擦除选区", replace: "重绘选区" };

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
  const translateUi = useUiText();
  const current =
    panel.intent?.action === "new"
      ? panel.intent.tool
      : (panel.fields.waiting?.request.tool ?? panel.fields.working);
  return (
    <div
      role="group"
      aria-label={translateUi("新建蒙版工具")}
      className="grid grid-cols-4 gap-x-1 gap-y-1.5"
    >
      {creationTools.map(({ kind, label, Icon }) => {
        const manual = kind === "brush" || kind === "linear" || kind === "radial";
        const smart = smartTools.some((tool) => tool.kind === kind);
        const unavailable = manual
          ? kind === "brush" && atPointLimit
          : (smart && panel.fields.modelStatus !== "ready") || Boolean(panel.fields.working);
        return (
          <MaskToolLabel key={kind} label={label}>
            <MaskToolButton
              aria-label={translateUi(label)}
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
  const translateUi = useUiText();
  const { modelStatus, modelError, installModel } = panel.fields;
  if (modelStatus === "ready") return null;
  const installing = modelStatus === "installing";
  const checking = modelStatus === "checking";
  return (
    <div
      role="region"
      aria-label={translateUi("DeepLab 模型")}
      className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/65 px-3 py-2.5 dark:bg-white/[0.04]"
    >
      <div className="min-w-0 space-y-0.5" role="status">
        <p className="text-[11px] font-medium">
          {checking
            ? translateUi("正在检查 DeepLab 模型…")
            : translateUi("智能选区需要 DeepLab 本地模型")}
        </p>
        {!checking && (
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            {modelError ? uiMessage(modelError) : translateUi("约 9 MB，安装后可在本机识别照片。")}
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
          {installing ? translateUi("正在安装…") : translateUi("下载并安装")}
        </Button>
      )}
    </div>
  );
}

export function MaskSelectionStatus({ panel, disabled }: { panel: Panel; disabled: boolean }) {
  const translateUi = useUiText();
  const { waiting, working, message, cancel, importDepth, toggleChoice, applyChoices } =
    panel.fields;
  const input = useRef<HTMLInputElement>(null);
  const manual = !waiting && !working && !message && !disabled ? panel.intent : undefined;
  if (!waiting && !working && !message && !manual) return null;

  const tool = creationTools.find(
    ({ kind }) => kind === (working ?? waiting?.request.tool ?? manual?.tool),
  );
  const onlyMessage = Boolean(message && !waiting && !working && !manual);
  const Icon = working ? LoaderCircle : (tool?.Icon ?? CircleAlert);
  const close = waiting || working ? cancel : () => panel.changeIntent();
  let title = tool?.label ?? message;
  if (working) {
    title = rangeTools.some(({ kind }) => kind === working)
      ? translateUi("正在生成范围选区…")
      : translateUi("正在分析照片…");
  } else if (waiting?.type === "choices") {
    title =
      waiting.request.tool === "people" ? translateUi("选择人物") : translateUi("选择风景区域");
  } else if (manual && manual.action !== "new") {
    title = translateUi(editTitles[manual.action]);
  }

  let hint: string | undefined;
  if (waiting?.type === "point") {
    hint =
      waiting.request.tool === "object"
        ? translateUi("在照片上点选要调整的物体。")
        : translateUi("在照片上点选要匹配的颜色。");
  } else if (waiting?.type === "depth") {
    hint = translateUi("导入与照片对齐的灰度深度图，黑色近，白色远。");
  } else if (manual) {
    hint =
      manual.action === "subtract"
        ? translateUi("在照片上涂抹要擦除的区域。")
        : translateUi(manualPrompts[manual.tool]);
  }

  return (
    <section
      aria-label={translateUi("蒙版操作提示")}
      className="space-y-2 rounded-xl border border-border/70 bg-background/65 p-2.5 dark:bg-white/[0.035]"
    >
      <div className="flex min-h-6 items-center gap-2">
        <Icon
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground",
            working && "motion-safe:animate-spin",
          )}
        />
        <p
          className="min-w-0 flex-1 text-[11px] font-medium"
          role={working || onlyMessage ? "status" : undefined}
        >
          {title && uiMessage(title)}
        </p>
        {!onlyMessage && (
          <IconTooltip label={translateUi("取消当前操作")}>
            <MaskToolButton
              size="icon-xs"
              aria-label={translateUi("取消当前蒙版操作")}
              onClick={close}
            >
              <X aria-hidden="true" />
            </MaskToolButton>
          </IconTooltip>
        )}
      </div>
      {message && !onlyMessage && (
        <p
          role="status"
          className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          {uiMessage(message)}
        </p>
      )}
      {!working && hint && (
        <p className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p>
      )}
      {manual?.tool === "brush" && (
        <AdjustmentSlider
          label={translateUi("画笔大小")}
          min={1}
          value={panel.size}
          onChange={panel.setSize}
        />
      )}
      {(manual?.tool === "brush" || manual?.tool === "radial") && (
        <AdjustmentSlider
          label={translateUi("羽化")}
          min={0}
          value={panel.feather}
          onChange={panel.setFeather}
        />
      )}
      {waiting?.type === "depth" && !working && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="rounded-lg"
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden="true" /> {translateUi("导入深度图")}
          </Button>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label={translateUi("导入蒙版深度图")}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) importDepth(file);
            }}
          />
        </div>
      )}
      {waiting?.type === "choices" && !working && (
        <>
          <ul className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto">
            {waiting.choices.map(({ label }, index) => {
              const checked = waiting.picked.includes(index);
              return (
                <li key={label} className="min-w-0">
                  <label
                    className={cn(
                      "flex min-h-7 cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-transparent px-2 text-[11px] transition-colors hover:bg-foreground/[0.04]",
                      checked
                        ? "border-foreground/10 bg-foreground/[0.06] font-medium text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    <span className="truncate">{uiMessage(label)}</span>
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleChoice(index)}
                      className="size-3.5 rounded-full shadow-none focus-visible:ring-1 [&_[data-slot=checkbox-indicator]_svg]:size-2.5"
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end border-t border-border/60 pt-2">
            <Button
              type="button"
              size="xs"
              className="h-7 rounded-lg"
              disabled={!waiting.picked.length}
              onClick={applyChoices}
            >
              <Check aria-hidden="true" /> {translateUi("创建选区")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function MaskRangeControls({ panel, disabled }: { panel: Panel; disabled: boolean }) {
  const translateUi = useUiText();
  const { selected, range } = panel;
  if (!selected || !range) return null;
  const { component, index } = range;
  return (
    <section
      aria-label={uiMessage(maskComponentTool(component).label)}
      className="space-y-2 rounded-lg bg-foreground/[0.035] p-2"
    >
      <h4 className="text-[11px] font-medium">{uiMessage(maskComponentTool(component).label)}</h4>
      {component.source === "color" ? (
        <>
          <AdjustmentSlider
            label={translateUi("颜色容差")}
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
            <Pipette /> {translateUi("重新取色")}
          </Button>
        </>
      ) : (
        <>
          <AdjustmentSlider
            label={component.source === "depth" ? translateUi("近端") : translateUi("亮度下限")}
            min={0}
            max={100}
            value={Math.round(component.min * 100)}
            disabled={disabled}
            onChange={(value) => panel.changeRange({ min: Math.min(value / 100, component.max) })}
          />
          <AdjustmentSlider
            label={component.source === "depth" ? translateUi("远端") : translateUi("亮度上限")}
            min={0}
            max={100}
            value={Math.round(component.max * 100)}
            disabled={disabled}
            onChange={(value) => panel.changeRange({ max: Math.max(value / 100, component.min) })}
          />
        </>
      )}
      <AdjustmentSlider
        label={translateUi("范围过渡")}
        min={0}
        max={100}
        value={Math.round(component.feather * 100)}
        onChange={(value) => panel.changeRange({ feather: value / 100 })}
        disabled={disabled}
      />
    </section>
  );
}
