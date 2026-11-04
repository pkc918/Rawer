import { useState } from "react";
import { Circle, Hexagon, Pentagon, Star } from "lucide-react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentToggle } from "@/components/editor/AdjustmentToggle";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

const shapes = [
  { value: "circle", label: "圆形", Icon: Circle },
  { value: "pentagon", label: "五边形", Icon: Pentagon },
  { value: "hexagon", label: "六边形", Icon: Hexagon },
  { value: "star", label: "星形", Icon: Star },
];

export function LensBlurPanel() {
  const [enabled, setEnabled] = useState(false);
  const [amount, setAmount] = useState(50);
  const [focus, setFocus] = useState([25, 75]);
  const [shape, setShape] = useState("circle");
  const [boost, setBoost] = useState(0);

  return (
    <AdjustmentSection title="镜头模糊" defaultOpen={false}>
      <AdjustmentToggle label="启用镜头模糊" checked={enabled} onChange={setEnabled} />
      <AdjustmentSlider
        label="模糊量"
        min={0}
        value={amount}
        onChange={setAmount}
        disabled={!enabled}
      />
      <div className={enabled ? "space-y-2" : "space-y-2 opacity-40"}>
        <div className="flex items-center justify-between text-[11px]">
          <span>对焦范围</span>
          <span className="text-muted-foreground tabular-nums">
            {focus[0]}–{focus[1]}
          </span>
        </div>
        <Slider
          aria-label="对焦范围"
          thumbLabels={["近端焦点", "远端焦点"]}
          disabled={!enabled}
          value={focus}
          min={0}
          max={100}
          minStepsBetweenThumbs={1}
          onValueChange={setFocus}
          className="h-5 [&_[data-slot=slider-range]]:bg-foreground/40 [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:border-foreground/30 [&_[data-slot=slider-thumb]]:bg-zinc-50 [&_[data-slot=slider-track]]:h-1"
        />
        <div className="flex justify-between text-[10px] text-muted-foreground">
          <span>近</span>
          <span>远</span>
        </div>
      </div>
      <div className={enabled ? "space-y-2" : "space-y-2 opacity-40"}>
        <p className="text-[11px]">散景形状</p>
        <div
          role="group"
          aria-label="散景形状"
          className="flex gap-1 rounded-lg bg-foreground/[0.04] p-1"
        >
          {shapes.map(({ value, label, Icon }) => (
            <Button
              key={value}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={label}
              aria-pressed={shape === value}
              disabled={!enabled}
              onClick={() => setShape(value)}
              className="h-8 flex-1 rounded-md aria-pressed:bg-background/80 dark:aria-pressed:bg-white/10"
            >
              <Icon aria-hidden="true" className="size-4" strokeWidth={1.5} />
            </Button>
          ))}
        </div>
      </div>
      <AdjustmentSlider
        label="散景增强"
        min={0}
        value={boost}
        onChange={setBoost}
        disabled={!enabled}
      />
    </AdjustmentSection>
  );
}
