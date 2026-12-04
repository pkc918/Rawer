import { useUiText } from "@/i18n/uiText";
import {
  Ban,
  ChevronDown,
  Columns2,
  Eye,
  EyeOff,
  Grid3X3,
  RotateCcw,
  Rows2,
  ScanLine,
  Sparkles,
} from "lucide-react";
import { AdjustmentSlider } from "./AdjustmentSlider";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  defaultGeometry,
  geometryControls,
  sameGeometry,
  manualGeometryKeys,
  type GeometrySettings,
  type UprightMode,
} from "@/features/editor/geometry";
import { orientedUpright } from "@/features/editor/upright";
import { cn } from "@/lib/utils";

const modes = [
  ["off", "关闭", Ban],
  ["auto", "自动", Sparkles],
  ["level", "水平校正", Rows2],
  ["vertical", "垂直校正", Columns2],
  ["full", "完全校正", Grid3X3],
  ["guided", "引导式", ScanLine],
] as const;

type GeometryPanelProps = {
  values?: GeometrySettings;
  onChange: (values?: GeometrySettings) => void;
  sourceAspect: number;
  preview: boolean;
  onTogglePreview: () => void;
  disabled: boolean;
  pixels?: ImageData;
  guiding: boolean;
  onGuidingChange: (value: boolean) => void;
};

export function GeometryPanel({
  values = defaultGeometry,
  onChange,
  sourceAspect,
  preview,
  onTogglePreview,
  disabled,
  pixels,
  guiding,
  onGuidingChange,
}: GeometryPanelProps) {
  const translateUi = useUiText();
  const hasCorrection = !sameGeometry(values, {
    ...defaultGeometry,
    orientation: values.orientation,
  });
  function select(upright: UprightMode) {
    onGuidingChange(upright === "guided");
    if (upright === "off" && values.upright === "off") return;
    onChange({
      ...values,
      upright,
      correction: orientedUpright(upright, values, sourceAspect, pixels),
    });
  }

  return (
    <section
      aria-label={translateUi("几何")}
      className="space-y-3 border-t border-foreground/8 px-4 py-3"
    >
      <header className="flex items-center justify-between">
        <h3 className="text-xs font-semibold">{translateUi("几何")}</h3>
        <div className="flex items-center gap-0.5">
          <IconTooltip label={preview ? translateUi("隐藏几何效果") : translateUi("显示几何效果")}>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={translateUi("预览几何效果")}
              aria-pressed={preview}
              disabled={disabled || !hasCorrection || guiding}
              onClick={onTogglePreview}
              className="size-7 text-muted-foreground"
            >
              {preview ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </Button>
          </IconTooltip>
          <IconTooltip label={translateUi("重置几何")}>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={translateUi("重置几何")}
              disabled={disabled || !hasCorrection}
              onClick={() => {
                onGuidingChange(false);
                onChange(
                  values.orientation
                    ? { ...defaultGeometry, orientation: values.orientation }
                    : undefined,
                );
              }}
              className="size-7 text-muted-foreground"
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </IconTooltip>
        </div>
      </header>
      <div
        role="group"
        aria-label={translateUi("Upright 透视校正")}
        className="flex items-center gap-2"
      >
        <span className="shrink-0 text-[11px] text-muted-foreground">Upright</span>
        <div className="grid min-w-0 flex-1 grid-cols-6 gap-0.5 rounded-full bg-foreground/5 p-0.5">
          {modes.map(([mode, label, Icon]) => (
            <IconTooltip key={mode} label={translateUi(label)} className="min-w-0">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled || (mode !== "off" && mode !== "guided" && !pixels)}
                aria-label={translateUi(label)}
                aria-pressed={values.upright === mode}
                onClick={() => select(mode)}
                className={cn(
                  "h-8 w-full rounded-full text-muted-foreground",
                  values.upright === mode && "bg-background text-foreground shadow-xs",
                )}
              >
                <Icon aria-hidden="true" className="size-3.5" />
              </Button>
            </IconTooltip>
          ))}
        </div>
      </div>
      {values.upright === "guided" ? (
        <div className="space-y-1">
          {guiding && (
            <p role="status" className="text-[10px] leading-4 text-muted-foreground">
              {values.guides?.length === 4
                ? translateUi("已绘制四条参考线。")
                : translateUi("沿照片中的水平线或垂直线拖动，至少绘制两条参考线。")}
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              aria-pressed={guiding}
              onClick={() => onGuidingChange(!guiding)}
            >
              {guiding ? translateUi("结束绘制") : translateUi("绘制参考线")}
            </Button>
            {Boolean(values.guides?.length) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() => onChange({ ...values, guides: undefined, correction: undefined })}
              >
                {translateUi("清除参考线")}
              </Button>
            )}
          </div>
        </div>
      ) : values.upright !== "off" && !values.correction ? (
        <p role="status" className="text-[10px] leading-4 text-muted-foreground">
          {translateUi("未检测到足够清晰的线条，可使用引导式或手动变换。")}
        </p>
      ) : null}
      <label className="flex items-center gap-2 text-[11px]">
        <Checkbox
          checked={Boolean(values.constrainCrop)}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ ...values, constrainCrop: checked === true })}
        />
        {translateUi("限制裁切")}
      </label>
      <Collapsible defaultOpen className="rounded-xl bg-foreground/[0.035]">
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="group h-9 w-full justify-between px-2.5 text-[11px] font-semibold"
          >
            {translateUi("手动变换")}
            <ChevronDown
              aria-hidden="true"
              className="size-3.5 text-muted-foreground group-data-[state=closed]:-rotate-90"
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-2 px-2.5 pt-1 pb-3">
          {manualGeometryKeys.map((key) => {
            const { label, min, max, step, value } = geometryControls[key];
            return (
              <AdjustmentSlider
                key={key}
                label={label}
                value={values[key]}
                min={min}
                max={max}
                step={step}
                decimals={step < 1 ? 1 : 0}
                centered
                gradient="var(--border)"
                disabled={disabled}
                onChange={(next) => onChange({ ...values, [key]: next })}
                onReset={() => onChange({ ...values, [key]: value })}
              />
            );
          })}
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
