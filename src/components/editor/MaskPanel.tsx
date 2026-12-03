import {
  Brush,
  Circle,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Blend,
  SlidersHorizontal,
  Minus,
  Pencil,
  Plus,
  Square,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MaskModelNotice,
  MaskRangeControls,
  MaskSelectionStatus,
  MaskSelectionTools,
  fieldTool,
  rangeTools,
} from "./MaskSelectionControls";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { cn } from "@/lib/utils";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { AdjustmentToggle } from "./AdjustmentToggle";
import {
  defaultMaskAdjustments,
  maxMaskComponents,
  maxMaskTotalPoints,
  maxMasks,
  type MaskAdjustments,
  type MaskComponent,
  type MaskTool,
} from "@/features/editor/masks";
import type { MaskIntent, useMaskWorkspace } from "@/features/editor/use-mask-workspace";

const tools = {
  brush: { label: "画笔", Icon: Brush },
  linear: { label: "线性渐变", Icon: Square },
  radial: { label: "径向渐变", Icon: Circle },
};
function componentTool(component: MaskComponent) {
  return component.kind === "range" || component.kind === "smart"
    ? fieldTool(component)
    : tools[component.kind];
}
const entries = Object.entries(tools) as [MaskTool, (typeof tools)[MaskTool]][];
const sliders = [
  ["exposure", "曝光"],
  ["highlights", "高光"],
  ["shadows", "阴影"],
  ["saturation", "饱和度"],
] satisfies [keyof MaskAdjustments, string][];
const card = "space-y-2.5 rounded-xl bg-background/50 p-3 dark:bg-white/[0.04]";
const maskAction =
  "gap-1 px-1 text-[10px] aria-pressed:bg-primary/10 aria-pressed:text-primary aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary/30";

type Panel = ReturnType<typeof useMaskWorkspace>["panel"];

function MaskTools({
  disabled,
  current,
  onSelect,
}: {
  disabled: boolean;
  current?: MaskTool;
  onSelect: (tool: MaskTool) => void;
}) {
  return (
    <div role="group" aria-label="创建蒙版" className="grid grid-cols-3 gap-1">
      {entries.map(([kind, { label, Icon }]) => (
        <Button
          key={kind}
          variant="ghost"
          type="button"
          disabled={disabled}
          aria-pressed={current === kind}
          onClick={() => onSelect(kind)}
          className="h-auto flex-col gap-1 rounded-lg bg-foreground/5 px-1 py-2 text-[10px] text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary"
        >
          <Icon className="size-4" />
          {label}
        </Button>
      ))}
    </div>
  );
}

function FeatherSlider({ panel }: { panel: Panel }) {
  return (
    <AdjustmentSlider label="羽化" min={0} value={panel.feather} onChange={panel.setFeather} />
  );
}

function BrushMaskControls({ panel }: { panel: Panel }) {
  return (
    <>
      <AdjustmentSlider label="画笔大小" min={1} value={panel.size} onChange={panel.setSize} />
      <FeatherSlider panel={panel} />
      <p className="text-[11px] text-muted-foreground">
        {panel.intent?.action === "subtract" ? "在照片上涂抹要擦除的区域。" : "在照片上涂抹选区。"}
      </p>
    </>
  );
}

function LinearMaskControls() {
  return <p className="text-[11px] text-muted-foreground">从效果最强处拖到效果消失处。</p>;
}

function RadialMaskControls({ panel }: { panel: Panel }) {
  return (
    <>
      <FeatherSlider panel={panel} />
      <p className="text-[11px] text-muted-foreground">在照片上拖出椭圆选区。</p>
    </>
  );
}

export function MaskPanel({ panel, disabled }: { panel: Panel; disabled: boolean }) {
  const { settings, selected, intent } = panel;
  const atMaskLimit = settings.items.length >= maxMasks;
  const atComponentLimit = Boolean(selected && selected.components.length >= maxMaskComponents);
  const atPointLimit = panel.pointCount >= maxMaskTotalPoints;
  function selectTool(tool: MaskTool) {
    if (tool === "brush" && atPointLimit) return;
    panel.changeIntent(
      intent?.action === "new" && intent.tool === tool ? undefined : { tool, action: "new" },
    );
  }

  function changeBrush(action: "add" | "subtract") {
    panel.changeIntent(intent?.action === action ? undefined : { tool: "brush", action });
  }

  return (
    <>
      <MaskModelNotice panel={panel} disabled={disabled} />
      <section className={card} aria-label="创建蒙版">
        <h3 className="text-xs font-semibold">新建蒙版</h3>
        <MaskSelectionTools panel={panel} disabled={disabled} atLimit={atMaskLimit} />
        <MaskTools
          disabled={disabled || atMaskLimit}
          current={intent?.action === "new" ? intent.tool : undefined}
          onSelect={selectTool}
        />
        <MaskSelectionStatus panel={panel} />
        {atMaskLimit && (
          <p className="text-[11px] text-muted-foreground">已达到每张照片的蒙版数量上限。</p>
        )}
        {atPointLimit && (
          <p className="text-[11px] text-muted-foreground">
            已达到画笔点位上限。删除笔划后可继续涂抹。
          </p>
        )}
        {intent && !disabled && (
          <>
            {intent.tool === "brush" && <BrushMaskControls panel={panel} />}
            {intent.tool === "linear" && <LinearMaskControls />}
            {intent.tool === "radial" && <RadialMaskControls panel={panel} />}
          </>
        )}
      </section>
      {selected && (
        <>
          <section className={card} aria-label="蒙版列表">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold">蒙版</h3>
              <AdjustmentToggle
                label="显示叠加层"
                checked={panel.showOverlay}
                disabled={disabled}
                onChange={panel.setShowOverlay}
              />
            </div>
            <ul className="space-y-1">
              {settings.items.map((mask) => {
                const active = selected.id === mask.id;
                const { Icon } = componentTool(mask.components[0]);
                return (
                  <li
                    key={mask.id}
                    className={cn(
                      "flex items-center gap-0.5 rounded-lg px-1",
                      active && "bg-foreground/6",
                    )}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-w-0 flex-1 justify-start gap-2 px-2 text-xs"
                      aria-pressed={active}
                      onClick={() => panel.select(mask.id)}
                      disabled={disabled}
                    >
                      <Icon className="size-3.5" />
                      <span className={cn("truncate", !mask.enabled && "text-muted-foreground")}>
                        {mask.name}
                      </span>
                    </Button>
                    <IconTooltip label={mask.enabled ? "停用蒙版" : "启用蒙版"}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`${mask.enabled ? "停用" : "启用"}${mask.name}`}
                        disabled={disabled}
                        onClick={() => panel.update(mask.id, { enabled: !mask.enabled })}
                      >
                        {mask.enabled ? <Eye /> : <EyeOff />}
                      </Button>
                    </IconTooltip>
                    <IconTooltip label="删除蒙版">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`删除${mask.name}`}
                        disabled={disabled}
                        onClick={() => panel.remove(mask.id)}
                      >
                        <Trash2 />
                      </Button>
                    </IconTooltip>
                  </li>
                );
              })}
            </ul>
            <div className="grid grid-cols-4 gap-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={maskAction}
                disabled={disabled || !selected.enabled || atComponentLimit || atPointLimit}
                aria-pressed={intent?.action === "add"}
                onClick={() => changeBrush("add")}
              >
                <Plus /> 添加
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={maskAction}
                disabled={disabled || !selected.enabled || atComponentLimit || atPointLimit}
                aria-pressed={intent?.action === "subtract"}
                onClick={() => changeBrush("subtract")}
              >
                <Eraser /> 擦除
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={maskAction}
                    disabled={
                      disabled ||
                      !selected.enabled ||
                      atComponentLimit ||
                      Boolean(panel.fields.working)
                    }
                    aria-label="与蒙版取交集"
                  >
                    <Blend /> 交集
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center">
                  {rangeTools.map(({ kind, label, Icon }) => (
                    <DropdownMenuItem
                      key={kind}
                      onSelect={() =>
                        panel.requestField(kind, { action: "intersect", maskId: selected.id })
                      }
                    >
                      <Icon /> {label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={maskAction}
                disabled={disabled || !selected.enabled}
                aria-pressed={selected.inverted}
                onClick={() => panel.update(selected.id, { inverted: !selected.inverted })}
              >
                <FlipHorizontal2 /> 反相
              </Button>
            </div>
            <ul className="max-h-36 space-y-0.5 overflow-y-auto">
              {selected.components.map((component, index) => {
                const { label } = componentTool(component);
                const OperationIcon = { add: Plus, subtract: Minus, intersect: Blend }[
                  component.operation
                ];
                const redraw: MaskIntent | undefined =
                  component.kind === "smart" || component.kind === "range"
                    ? undefined
                    : { tool: component.kind, action: "replace", index };
                return (
                  <li
                    key={index}
                    className="flex items-center gap-2 px-2 text-[11px] text-muted-foreground"
                  >
                    <OperationIcon aria-hidden="true" className="size-3" />
                    <span className="flex-1 truncate">{label}</span>
                    {component.kind === "range" && (
                      <IconTooltip label="编辑范围">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`编辑${label} ${index + 1}`}
                          disabled={disabled || !selected.enabled}
                          aria-pressed={panel.range?.index === index}
                          onClick={() => panel.chooseRange(index)}
                        >
                          <SlidersHorizontal />
                        </Button>
                      </IconTooltip>
                    )}
                    {redraw && (
                      <IconTooltip label="重绘选区">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`重绘${label} ${index + 1}`}
                          disabled={disabled || !selected.enabled}
                          aria-pressed={intent?.action === "replace" && intent.index === index}
                          onClick={() => {
                            if ("feather" in component)
                              panel.setFeather(Math.round(component.feather * 100));
                            panel.changeIntent(redraw);
                          }}
                        >
                          <Pencil />
                        </Button>
                      </IconTooltip>
                    )}
                    <IconTooltip label="删除选区">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`删除${label} ${index + 1}`}
                        disabled={disabled || selected.components.length === 1}
                        onClick={() => {
                          panel.changeIntent();
                          panel.update(selected.id, {
                            components: selected.components.filter((_, i) => i !== index),
                          });
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </IconTooltip>
                  </li>
                );
              })}
            </ul>
            <MaskRangeControls panel={panel} disabled={disabled || !selected.enabled} />
          </section>
          <section className={card} aria-label="局部调整">
            <h3 className="text-xs font-semibold">局部调整</h3>
            {sliders.map(([key, label]) => {
              const exposure = key === "exposure";
              const change = (value: number) => {
                panel.setShowOverlay(false);
                panel.update(selected.id, {
                  adjustments: { ...selected.adjustments, [key]: value },
                });
              };
              return (
                <AdjustmentSlider
                  key={key}
                  label={label}
                  ariaLabel={`局部${label}`}
                  value={selected.adjustments[key]}
                  disabled={disabled || !selected.enabled}
                  min={exposure ? -5 : -100}
                  max={exposure ? 5 : 100}
                  step={exposure ? 0.05 : 1}
                  decimals={exposure ? 2 : 0}
                  centered
                  onChange={change}
                  onReset={() => change(defaultMaskAdjustments[key])}
                />
              );
            })}
          </section>
        </>
      )}
    </>
  );
}
