import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Check, ChevronDown, RotateCcw, Lock, Unlock, ArrowLeftRight, Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  cropAngleFromDial,
  defaultCrop,
  dialAngle,
  setCropAspect,
  fitCropRotation,
  type CropSettings,
} from "@/features/editor/crop";

const DIAL_CENTER = 60;
const DIAL_RADIUS = 55;

function dialPoint(degrees: number, radius = DIAL_RADIUS) {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return {
    x: DIAL_CENTER + Math.cos(radians) * radius,
    y: DIAL_CENTER + Math.sin(radians) * radius,
  };
}

function arcPath(from: number, to: number, radius = DIAL_RADIUS) {
  const start = dialPoint(from, radius);
  const end = dialPoint(to, radius);
  const sweep = to > from ? 1 : 0;
  const largeArc = Math.abs(to - from) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${end.x} ${end.y}`;
}

function RatioGlyph({ ratio }: { ratio?: number | null }) {
  const value = ratio ?? 1.5;
  const width = value >= 1 ? 15 : 15 * value;
  const height = value >= 1 ? 15 / value : 15;
  return (
    <span
      aria-hidden="true"
      className="flex size-4 shrink-0 items-center justify-center text-foreground/50"
    >
      <span
        className={cn("rounded-[2px] border border-current", ratio == null && "border-dashed")}
        style={{ width, height }}
      />
    </span>
  );
}

function CropAngleDial({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const pointerId = useRef<number | undefined>(undefined);
  const lastPointerAngle = useRef(value);
  const [direction, setDirection] = useState<"cw" | "ccw">(value > 180 ? "ccw" : "cw");
  const knob = dialPoint(value);
  const sweep = direction === "cw" ? value : value - 360;
  const activePath = value < 0.05 || value > 359.95 ? undefined : arcPath(0, sweep);

  function moveDirection(from: number, to: number) {
    let delta = to - from;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (delta > 0) setDirection("cw");
    else if (delta < 0) setDirection("ccw");
  }

  function updateFromPointer(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    if (Math.hypot(dx, dy) < bounds.width * 0.08) return;
    const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const next = Math.round(((degrees + 360) % 360) * 10) / 10;
    moveDirection(lastPointerAngle.current, next);
    lastPointerAngle.current = next;
    onChange(next);
  }

  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    const step = event.shiftKey ? 1 : 0.1;
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? step
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? -step
          : 0;
    if (!delta) return;
    event.preventDefault();
    const next = Math.round(((value + delta + 360) % 360) * 10) / 10;
    setDirection(delta > 0 ? "cw" : "ccw");
    onChange(next);
  }

  return (
    <svg
      role="slider"
      aria-label="裁剪角度"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={value}
      aria-valuetext={`${value.toFixed(1)} 度`}
      tabIndex={disabled ? -1 : 0}
      viewBox="0 0 120 120"
      className={cn(
        "aspect-square w-[72%] max-w-[220px] cursor-grab touch-none text-foreground outline-none select-none active:cursor-grabbing",
        disabled && "pointer-events-none opacity-40",
      )}
      onPointerDown={(event) => {
        if (event.button !== 0 || disabled) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        pointerId.current = event.pointerId;
        lastPointerAngle.current = value;
        event.currentTarget.setPointerCapture(event.pointerId);
        updateFromPointer(event);
      }}
      onPointerMove={(event) => {
        if (pointerId.current !== event.pointerId) return;
        updateFromPointer(event);
      }}
      onPointerUp={(event) => {
        if (pointerId.current !== event.pointerId) return;
        updateFromPointer(event);
        pointerId.current = undefined;
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        pointerId.current = undefined;
      }}
      onDoubleClick={() => {
        if (disabled) return;
        setDirection("cw");
        onChange(0);
      }}
      onKeyDown={keyboard}
    >
      <circle
        cx={DIAL_CENTER}
        cy={DIAL_CENTER}
        r={DIAL_RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        opacity={0.1}
      />
      {activePath && (
        <path
          d={activePath}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          opacity={0.82}
        />
      )}
      <circle cx={knob.x} cy={knob.y} r={4.5} fill="currentColor" />
      <text
        x={DIAL_CENTER}
        y={DIAL_CENTER + 5}
        textAnchor="middle"
        fill="currentColor"
        fontSize={16}
        fontWeight={500}
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {value.toFixed(1)}°
      </text>
    </svg>
  );
}

export function CropPanel({
  straightening = false,
  onStraighteningChange,
  imageAspect = 1,
  values,
  disabled,
  onChange,
  onDone,
  grid,
  onGridChange,
}: {
  straightening?: boolean;
  onStraighteningChange?: (value: boolean) => void;
  imageAspect?: number;
  values: CropSettings;
  disabled: boolean;
  onChange: (values: CropSettings) => void;
  onDone: () => void;
  grid: boolean;
  onGridChange: (value: boolean) => void;
}) {
  const angleBase = useRef<CropSettings>(undefined);
  const changeAngle = (angle: number) =>
    onChange(fitCropRotation(angleBase.current ?? values, angle, imageAspect));
  const presets = [
    ["original", "原始比例", imageAspect],
    ["1", "1:1", 1],
    ["1.3333333333333333", "4:3", 4 / 3],
    ["1.5", "3:2", 3 / 2],
    ["1.25", "5:4", 5 / 4],
    ["1.7777777777777777", "16:9", 16 / 9],
  ] as const;
  const preset =
    values.aspect === null
      ? "free"
      : (presets.find(([, , ratio]) => Math.abs(ratio - values.aspect!) < 1e-6)?.[0] ?? "custom");
  const ratioLabel =
    preset === "free"
      ? "自由比例"
      : preset === "original"
        ? "原始比例"
        : (presets.find(([key]) => key === preset)?.[1] ?? "自定义比例");
  const activeRatio =
    preset === "original" ? imageAspect : preset === "free" ? null : values.aspect;
  const rotation = dialAngle(values.angle);
  const selectRatio = (key: string) => {
    if (key === "custom") return;
    onChange(
      setCropAspect(
        values,
        key === "free" ? null : key === "original" ? imageAspect : Number(key),
        imageAspect,
      ),
    );
  };

  return (
    <section aria-label="裁剪设置" className="flex min-h-full flex-col gap-5 px-4 pt-3 pb-0">
      <header className="flex h-7 items-center justify-between">
        <h2 className="text-[13px] font-semibold tracking-[-0.01em]">裁剪</h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="重置裁剪"
          disabled={disabled}
          onClick={() => {
            angleBase.current = undefined;
            onStraighteningChange?.(false);
            onChange({ ...defaultCrop });
          }}
          className="size-7 rounded-md p-0 text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground"
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </header>

      <section aria-label="宽高比" className="space-y-2">
        <p className="text-[10px] font-medium text-muted-foreground">宽高比</p>
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="裁剪宽高比"
                disabled={disabled}
                className="group -ml-1 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left text-[12px] font-medium text-foreground transition-colors hover:bg-foreground/[0.045] focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
              >
                <RatioGlyph ratio={activeRatio} />
                <span className="truncate">{ratioLabel}</span>
                <ChevronDown className="ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={6}
              className="w-52 rounded-xl border-foreground/10 bg-popover/95 p-1.5 shadow-xl backdrop-blur-xl"
            >
              <DropdownMenuLabel className="px-2 py-1 text-[10px] font-medium text-muted-foreground">
                选择比例
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup value={preset} onValueChange={selectRatio}>
                <DropdownMenuRadioItem
                  value="free"
                  className="rounded-lg py-1.5 pl-7 text-[11px] focus:bg-foreground/[0.06]"
                >
                  <span className="flex items-center gap-2">
                    <RatioGlyph ratio={null} />
                    自由比例
                  </span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  value="original"
                  className="rounded-lg py-1.5 pl-7 text-[11px] focus:bg-foreground/[0.06]"
                >
                  <span className="flex items-center gap-2">
                    <RatioGlyph ratio={imageAspect} />
                    原始比例
                  </span>
                </DropdownMenuRadioItem>
                <DropdownMenuSeparator className="my-1 bg-foreground/[0.06]" />
                {presets.slice(1).map(([key, label, ratio]) => (
                  <DropdownMenuRadioItem
                    key={key}
                    value={key}
                    className="rounded-lg py-1.5 pl-7 text-[11px] focus:bg-foreground/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <RatioGlyph ratio={ratio} />
                      {label}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
                {preset === "custom" && (
                  <DropdownMenuRadioItem
                    value="custom"
                    disabled
                    className="rounded-lg py-1.5 pl-7 text-[11px]"
                  >
                    <span className="flex items-center gap-2">
                      <RatioGlyph ratio={values.aspect} />
                      自定义比例
                    </span>
                  </DropdownMenuRadioItem>
                )}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="锁定裁剪比例"
            aria-pressed={values.locked}
            disabled={disabled}
            onClick={() =>
              onChange({
                ...values,
                locked: !values.locked,
                aspect: values.locked ? null : (values.width * imageAspect) / values.height,
              })
            }
            className={cn(
              "size-8 rounded-md p-0 text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground",
              values.locked && "text-foreground",
            )}
          >
            {values.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="切换横竖比例"
            disabled={disabled}
            onClick={() =>
              onChange(
                setCropAspect(
                  values,
                  1 / (values.aspect ?? (values.width * imageAspect) / values.height),
                  imageAspect,
                ),
              )
            }
            className="size-8 rounded-md p-0 text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground"
          >
            <ArrowLeftRight className="size-3.5" />
          </Button>
        </div>
      </section>

      <section aria-label="角度与拉直" className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-medium text-muted-foreground">角度</p>
          <div className="flex items-center gap-0.5">
            <IconTooltip label={straightening ? "取消拉直" : "拉直工具"}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={straightening ? "取消拉直" : "拉直工具"}
                aria-pressed={straightening}
                onClick={() => onStraighteningChange?.(!straightening)}
                className={cn(
                  "size-6 rounded-md p-0 text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground",
                  straightening && "bg-foreground/[0.07] text-foreground",
                )}
              >
                <Ruler className="size-3" />
              </Button>
            </IconTooltip>
            <IconTooltip label="重置角度">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label="重置角度"
                onClick={() => {
                  angleBase.current = undefined;
                  onChange(fitCropRotation(values, 0, imageAspect));
                }}
                className="size-6 rounded-md p-0 text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground"
              >
                <RotateCcw className="size-3" />
              </Button>
            </IconTooltip>
          </div>
        </div>
        <div
          className="flex justify-center py-1"
          onPointerDownCapture={() => {
            angleBase.current = values;
          }}
        >
          <CropAngleDial
            value={rotation}
            disabled={disabled}
            onChange={(next) => changeAngle(cropAngleFromDial(next))}
          />
        </div>
        {straightening && (
          <p role="status" className="text-[10px] leading-4 text-muted-foreground">
            沿照片中的水平线或垂直线拖动，松开后自动拉直。
          </p>
        )}
      </section>

      <section aria-label="构图辅助" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium">构图辅助</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">三分线</p>
          </div>
          <Switch
            size="sm"
            checked={grid}
            onCheckedChange={onGridChange}
            disabled={disabled}
            aria-label="显示三分线"
          />
        </div>
      </section>

      <div className="sticky bottom-0 -mx-4 mt-auto bg-gradient-to-t from-background via-background/95 to-transparent px-4 pt-4 pb-3">
        <Button
          type="button"
          disabled={disabled}
          onClick={onDone}
          className="h-9 w-full rounded-lg bg-foreground text-[11px] font-medium text-background shadow-sm hover:bg-foreground/90"
        >
          <Check className="size-3.5" />
          完成裁剪
        </Button>
        <p className="mt-2 px-1 text-[10px] leading-4 text-muted-foreground">
          裁剪保留完整原片 · Enter 完成 · Esc 返回
        </p>
      </div>
    </section>
  );
}
