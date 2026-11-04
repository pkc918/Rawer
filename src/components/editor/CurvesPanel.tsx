import { useRef, useState, type PointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const channels = [
  { value: "rgb", label: "RGB", color: "#a1a1aa" },
  { value: "red", label: "红", color: "#f87171" },
  { value: "green", label: "绿", color: "#4ade80" },
  { value: "blue", label: "蓝", color: "#60a5fa" },
];
const positions = [0, 64, 128, 192, 255];
const presets = [
  { value: "linear", label: "线性", points: positions },
  { value: "medium", label: "中等对比度", points: [0, 48, 128, 208, 255] },
  { value: "strong", label: "强对比度", points: [0, 32, 128, 224, 255] },
];

// Monotone tangents keep each segment within its two control points.
function curvePath(values: number[]) {
  const slopes = values
    .slice(1)
    .map((value, index) => (value - values[index]) / (positions[index + 1] - positions[index]));
  const tangents = values.map((_, index) => {
    if (index === 0) return slopes[0];
    if (index === values.length - 1) return slopes[slopes.length - 1];
    const before = slopes[index - 1];
    const after = slopes[index];
    return before * after <= 0 ? 0 : 2 / (1 / before + 1 / after);
  });
  return values.slice(1).reduce(
    (path, value, index) => {
      const width = positions[index + 1] - positions[index];
      return `${path} C${positions[index] + width / 3},${255 - values[index] - (tangents[index] * width) / 3} ${positions[index + 1] - width / 3},${255 - value + (tangents[index + 1] * width) / 3} ${positions[index + 1]},${255 - value}`;
    },
    `M0,${255 - values[0]}`,
  );
}

export function CurvesPanel() {
  const [channel, setChannel] = useState("rgb");
  const [curves, setCurves] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(channels.map(({ value }) => [value, [...positions]])),
  );
  const [selected, setSelected] = useState(2);
  const dragging = useRef<number | null>(null);
  const points = curves[channel];
  const activeChannel = channels.find((item) => item.value === channel)!;
  const preset =
    presets.find((item) => item.points.every((value, index) => value === points[index]))?.value ??
    "custom";
  const changePoint = (index: number, value: number) => {
    setCurves((current) => ({
      ...current,
      [channel]: current[channel].map((point, i) =>
        i === index ? Math.max(0, Math.min(255, Math.round(value))) : point,
      ),
    }));
  };
  const movePoint = (event: PointerEvent<SVGSVGElement>, index: number) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    changePoint(index, 255 * (1 - (event.clientY - bounds.top) / bounds.height));
  };

  return (
    <AdjustmentSection title="曲线" defaultOpen={false}>
      <AdjustmentChoices
        label="曲线通道"
        options={channels}
        value={channel}
        onChange={setChannel}
      />
      <div className="rounded-lg bg-zinc-900 p-2">
        <svg
          viewBox="0 0 255 255"
          role="group"
          aria-label={`${activeChannel.label}曲线编辑器`}
          className="block aspect-square w-full touch-none overflow-visible select-none"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = (255 * (event.clientX - bounds.left)) / bounds.width;
            const nearest = positions.reduce(
              (best, position, index) =>
                Math.abs(position - x) < Math.abs(positions[best] - x) ? index : best,
              0,
            );
            dragging.current = nearest;
            setSelected(nearest);
            event.currentTarget.setPointerCapture(event.pointerId);
            movePoint(event, nearest);
          }}
          onPointerMove={(event) => {
            if (dragging.current !== null) movePoint(event, dragging.current);
          }}
          onPointerUp={(event) => {
            dragging.current = null;
            event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            dragging.current = null;
          }}
          onLostPointerCapture={() => {
            dragging.current = null;
          }}
        >
          <path d="M0,255 L255,0" stroke="white" strokeOpacity="0.12" strokeWidth="1" />
          <path
            d={curvePath(points)}
            fill="none"
            stroke={channel === "rgb" ? "#e4e4e7" : activeChannel.color}
            strokeWidth="2"
          />
          {points.map((value, index) => (
            <circle
              key={positions[index]}
              cx={positions[index]}
              cy={255 - value}
              r={index === selected ? 5 : 3.5}
              fill={index === selected ? "#fafafa" : "#27272a"}
              stroke={channel === "rgb" ? "#e4e4e7" : activeChannel.color}
              strokeWidth="1.5"
              role="slider"
              tabIndex={0}
              aria-label={`${activeChannel.label}输入${positions[index]}的输出`}
              aria-orientation="vertical"
              aria-valuemin={0}
              aria-valuemax={255}
              aria-valuenow={value}
              onFocus={() => setSelected(index)}
              onKeyDown={(event) => {
                const delta =
                  event.key === "ArrowUp" || event.key === "ArrowRight"
                    ? 1
                    : event.key === "ArrowDown" || event.key === "ArrowLeft"
                      ? -1
                      : 0;
                if (delta || event.key === "Home" || event.key === "End") {
                  event.preventDefault();
                  changePoint(
                    index,
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? 255
                        : value + delta * (event.shiftKey ? 10 : 1),
                  );
                }
              }}
              className="cursor-ns-resize focus:outline-none focus:stroke-white focus:stroke-3"
            />
          ))}
        </svg>
      </div>
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="tabular-nums">输入 {positions[selected]}</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          aria-label="重置当前曲线"
          onClick={() => setCurves((current) => ({ ...current, [channel]: [...positions] }))}
          className="h-6 gap-1 px-1.5 text-[10px]"
        >
          <RotateCcw className="size-3" aria-hidden="true" />
          重置
        </Button>
      </div>
      <AdjustmentSlider
        label="输出"
        ariaLabel={`${activeChannel.label}曲线输出`}
        value={points[selected]}
        min={0}
        max={255}
        onChange={(value) => changePoint(selected, value)}
      />
      <Select
        value={preset}
        onValueChange={(value) => {
          const next = presets.find((item) => item.value === value);
          if (next) setCurves((current) => ({ ...current, [channel]: [...next.points] }));
        }}
      >
        <SelectTrigger
          aria-label="曲线预设"
          size="sm"
          className="w-full rounded-md border-0 bg-foreground/[0.04] text-[11px] shadow-none"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {presets.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
          <SelectItem value="custom" disabled>
            自定义
          </SelectItem>
        </SelectContent>
      </Select>
    </AdjustmentSection>
  );
}
