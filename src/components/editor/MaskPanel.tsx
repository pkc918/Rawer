import { useUiText } from "@/i18n/uiText";
import { useEffect, useRef } from "react";
import {
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Blend,
  SlidersHorizontal,
  Minus,
  Pencil,
  Plus,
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
  maskComponentTool,
  rangeTools,
} from "./MaskSelectionControls";
import { MaskToolButton } from "./MaskToolButton";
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
  type MaskTool,
} from "@/features/editor/masks";
import type { MaskIntent, useMaskWorkspace } from "@/features/editor/use-mask-workspace";

const sliders = [
  ["exposure", "曝光"],
  ["highlights", "高光"],
  ["shadows", "阴影"],
  ["saturation", "饱和度"],
] satisfies [keyof MaskAdjustments, string][];
const card = "space-y-2.5 rounded-xl bg-background/50 p-3 dark:bg-white/[0.04]";
const actionButton =
  "w-full aria-pressed:bg-background aria-pressed:shadow-xs data-[state=open]:bg-background data-[state=open]:shadow-xs dark:aria-pressed:bg-white/10 dark:data-[state=open]:bg-white/10";
const maskRowButton = "hover:bg-transparent dark:hover:bg-transparent";
type Panel = ReturnType<typeof useMaskWorkspace>["panel"];

type MaskPanelProps = { panel: Panel; disabled: boolean };

export function MaskPanel({
  panel,
  disabled,
  showList = true,
}: MaskPanelProps & { showList?: boolean }) {
  const translateUi = useUiText();
  const { settings, selected, intent } = panel;
  const atMaskLimit = settings.items.length >= maxMasks;
  const atPointLimit = panel.pointCount >= maxMaskTotalPoints;
  function selectTool(tool: MaskTool) {
    if (tool === "brush" && atPointLimit) return;
    panel.changeIntent(
      intent?.action === "new" && intent.tool === tool ? undefined : { tool, action: "new" },
    );
  }

  return (
    <>
      <MaskModelNotice panel={panel} disabled={disabled} />
      <section className={card} aria-label={translateUi("创建蒙版")}>
        <h3 className="text-xs font-semibold">{translateUi("新建蒙版")}</h3>
        <MaskSelectionTools
          panel={panel}
          disabled={disabled}
          atLimit={atMaskLimit}
          atPointLimit={atPointLimit}
          onSelectManual={selectTool}
        />
        <MaskSelectionStatus panel={panel} disabled={disabled} />
        {atMaskLimit && (
          <p className="text-[11px] text-muted-foreground">
            {translateUi("已达到每张照片的蒙版数量上限。")}
          </p>
        )}
        {atPointLimit && (
          <p className="text-[11px] text-muted-foreground">
            {translateUi("已达到画笔点位上限。删除笔划后可继续涂抹。")}
          </p>
        )}
      </section>
      {showList && <MaskList panel={panel} disabled={disabled} />}
      {selected && (
        <section className={card} aria-label={translateUi("局部调整")}>
          <h3 className="text-xs font-semibold">{translateUi("局部调整")}</h3>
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
                ariaLabel={translateUi("局部{{v1}}", [translateUi(label)])}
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
      )}
    </>
  );
}

export function MaskList({ panel, disabled }: MaskPanelProps) {
  const translateUi = useUiText();
  const { settings, selected, intent } = panel;
  const activeRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [selected?.id]);
  if (!selected) return null;

  const atComponentLimit = selected.components.length >= maxMaskComponents;
  const atPointLimit = panel.pointCount >= maxMaskTotalPoints;
  function changeBrush(action: "add" | "subtract") {
    panel.changeIntent(intent?.action === action ? undefined : { tool: "brush", action });
  }

  return (
    <section className={card} aria-label={translateUi("蒙版列表")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold">{translateUi("蒙版")}</h3>
        <AdjustmentToggle
          label={translateUi("显示叠加层")}
          checked={panel.showOverlay}
          disabled={disabled}
          onChange={panel.setShowOverlay}
        />
      </div>
      <ul className="max-h-44 space-y-1 overflow-y-auto overscroll-contain">
        {settings.items.map((mask) => {
          const active = selected.id === mask.id;
          const { Icon } = maskComponentTool(mask.components[0]);
          return (
            <li
              key={mask.id}
              ref={active ? activeRow : undefined}
              className={cn(
                "flex items-center gap-0.5 rounded-lg px-1 transition-colors",
                active && "bg-foreground/8",
                !disabled && (active ? "hover:bg-foreground/10" : "hover:bg-foreground/5"),
              )}
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn("min-w-0 flex-1 justify-start gap-2 px-2 text-xs", maskRowButton)}
                aria-pressed={active}
                onClick={() => panel.select(mask.id)}
                disabled={disabled}
              >
                <Icon className="size-3" aria-hidden="true" />
                <span className={cn("truncate", !mask.enabled && "text-muted-foreground")}>
                  {mask.name}
                </span>
              </Button>
              <IconTooltip label={mask.enabled ? translateUi("停用蒙版") : translateUi("启用蒙版")}>
                <MaskToolButton
                  size="icon-sm"
                  className={maskRowButton}
                  aria-label={`${mask.enabled ? translateUi("停用{{v1}}", [mask.name]) : translateUi("启用{{v1}}", [mask.name])}`}
                  disabled={disabled}
                  onClick={() => panel.update(mask.id, { enabled: !mask.enabled })}
                >
                  {mask.enabled ? (
                    <Eye className="size-3" aria-hidden="true" />
                  ) : (
                    <EyeOff className="size-3" aria-hidden="true" />
                  )}
                </MaskToolButton>
              </IconTooltip>
              <IconTooltip label={translateUi("删除蒙版")}>
                <MaskToolButton
                  size="icon-sm"
                  className={maskRowButton}
                  aria-label={translateUi("删除{{v1}}", [mask.name])}
                  disabled={disabled}
                  onClick={() => panel.remove(mask.id)}
                >
                  <Trash2 className="size-3" aria-hidden="true" />
                </MaskToolButton>
              </IconTooltip>
            </li>
          );
        })}
      </ul>
      <div
        role="group"
        aria-label={translateUi("蒙版操作")}
        className="grid grid-cols-4 gap-0.5 rounded-full bg-foreground/5 p-0.5"
      >
        <IconTooltip label={translateUi("添加")} className="min-w-0">
          <MaskToolButton
            size="icon-sm"
            className={actionButton}
            aria-label={translateUi("添加")}
            disabled={disabled || !selected.enabled || atComponentLimit || atPointLimit}
            aria-pressed={intent?.action === "add"}
            onClick={() => changeBrush("add")}
          >
            <Plus aria-hidden="true" />
          </MaskToolButton>
        </IconTooltip>
        <IconTooltip label={translateUi("擦除")} className="min-w-0">
          <MaskToolButton
            size="icon-sm"
            className={actionButton}
            aria-label={translateUi("擦除")}
            disabled={disabled || !selected.enabled || atComponentLimit || atPointLimit}
            aria-pressed={intent?.action === "subtract"}
            onClick={() => changeBrush("subtract")}
          >
            <Eraser aria-hidden="true" />
          </MaskToolButton>
        </IconTooltip>
        <DropdownMenu>
          <IconTooltip label={translateUi("交集")} className="min-w-0">
            <DropdownMenuTrigger asChild>
              <MaskToolButton
                size="icon-sm"
                className={actionButton}
                disabled={
                  disabled || !selected.enabled || atComponentLimit || Boolean(panel.fields.working)
                }
                aria-label={translateUi("与蒙版取交集")}
              >
                <Blend aria-hidden="true" />
              </MaskToolButton>
            </DropdownMenuTrigger>
          </IconTooltip>
          <DropdownMenuContent align="center">
            {rangeTools.map(({ kind, label, Icon }) => (
              <DropdownMenuItem
                key={kind}
                onSelect={() =>
                  panel.requestField(kind, { action: "intersect", maskId: selected.id })
                }
              >
                <Icon /> {translateUi(label)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <IconTooltip label={translateUi("反相")} className="min-w-0">
          <MaskToolButton
            size="icon-sm"
            className={actionButton}
            aria-label={translateUi("反相")}
            disabled={disabled || !selected.enabled}
            aria-pressed={selected.inverted}
            onClick={() => panel.update(selected.id, { inverted: !selected.inverted })}
          >
            <FlipHorizontal2 aria-hidden="true" />
          </MaskToolButton>
        </IconTooltip>
      </div>
      <ul className="max-h-36 space-y-0.5 overflow-y-auto">
        {selected.components.map((component, index) => {
          const { label } = maskComponentTool(component);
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
              <span className="flex-1 truncate">{translateUi(label)}</span>
              {component.kind === "range" && (
                <IconTooltip label={translateUi("编辑范围")}>
                  <MaskToolButton
                    size="icon-xs"
                    aria-label={translateUi("编辑{{v1}} {{v2}}", [translateUi(label), index + 1])}
                    disabled={disabled || !selected.enabled}
                    aria-pressed={panel.range?.index === index}
                    onClick={() => panel.chooseRange(index)}
                  >
                    <SlidersHorizontal />
                  </MaskToolButton>
                </IconTooltip>
              )}
              {redraw && (
                <IconTooltip label={translateUi("重绘选区")}>
                  <MaskToolButton
                    size="icon-xs"
                    aria-label={translateUi("重绘{{v1}} {{v2}}", [translateUi(label), index + 1])}
                    disabled={disabled || !selected.enabled}
                    aria-pressed={intent?.action === "replace" && intent.index === index}
                    onClick={() => {
                      if ("feather" in component)
                        panel.setFeather(Math.round(component.feather * 100));
                      panel.changeIntent(redraw);
                    }}
                  >
                    <Pencil />
                  </MaskToolButton>
                </IconTooltip>
              )}
              <IconTooltip label={translateUi("删除选区")}>
                <MaskToolButton
                  size="icon-xs"
                  aria-label={translateUi("删除{{v1}} {{v2}}", [translateUi(label), index + 1])}
                  disabled={disabled || selected.components.length === 1}
                  onClick={() => {
                    panel.changeIntent();
                    panel.update(selected.id, {
                      components: selected.components.filter((_, i) => i !== index),
                    });
                  }}
                >
                  <Trash2 />
                </MaskToolButton>
              </IconTooltip>
            </li>
          );
        })}
      </ul>
      <MaskRangeControls panel={panel} disabled={disabled || !selected.enabled} />
    </section>
  );
}
