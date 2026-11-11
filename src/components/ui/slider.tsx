import * as React from "react";
import { cn } from "@/lib/utils";
import { Slider as SliderPrimitive } from "radix-ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function SliderTooltipThumb({
  tooltip,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Thumb> & { tooltip: string }) {
  const [open, setOpen] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  return (
    <Tooltip open={open || dragging} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <SliderPrimitive.Thumb
          {...props}
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onLostPointerCapture={() => setDragging(false)}
          onKeyDown={(event) => {
            if (
              ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)
            )
              setOpen(true);
          }}
        />
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={8} className="max-w-60 text-[11px] tabular-nums">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  thumbLabels,
  thumbTooltips,
  onReset,
  onDoubleClick,
  disabled,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  thumbLabels?: string[];
  thumbTooltips?: string[];
  onReset?: () => void;
}) {
  const _values = React.useMemo(
    () => (Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [min, max]),
    [value, defaultValue, min, max],
  );

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      disabled={disabled}
      onDoubleClick={(event) => {
        onDoubleClick?.(event);
        if (event.defaultPrevented || disabled || !onReset) return;
        event.preventDefault();
        onReset();
      }}
      className={cn(
        "relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col",
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          "relative grow overflow-hidden rounded-full bg-muted data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5",
        )}
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className={cn(
            "absolute bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full",
          )}
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => {
        const thumbProps = {
          "aria-label": thumbLabels?.[index] ?? props["aria-label"],
          "aria-labelledby": props["aria-labelledby"],
          "aria-valuetext": props["aria-valuetext"],
          "data-slot": "slider-thumb",
          className:
            "block size-4 shrink-0 rounded-full border border-primary bg-white shadow-sm ring-ring/50 transition-[color,box-shadow] hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50",
        };
        return thumbTooltips?.[index] ? (
          <SliderTooltipThumb key={index} {...thumbProps} tooltip={thumbTooltips[index]} />
        ) : (
          <SliderPrimitive.Thumb key={index} {...thumbProps} />
        );
      })}
    </SliderPrimitive.Root>
  );
}

export { Slider };
