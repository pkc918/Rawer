import { useState } from "react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";
import { Button } from "@/components/ui/button";

const colors = [
  { key: "red", label: "红色", hue: 0, color: "#e76a68" },
  { key: "orange", label: "橙色", hue: 30, color: "#e9a35e" },
  { key: "yellow", label: "黄色", hue: 60, color: "#dac85a" },
  { key: "green", label: "绿色", hue: 120, color: "#6cb67a" },
  { key: "aqua", label: "浅绿色", hue: 180, color: "#5bbcb9" },
  { key: "blue", label: "蓝色", hue: 240, color: "#6486d6" },
  { key: "purple", label: "紫色", hue: 270, color: "#9b78ce" },
  { key: "magenta", label: "洋红色", hue: 300, color: "#cd77b4" },
];
type Mix = { hue: number; saturation: number; luminance: number };

export function ColorMixerPanel() {
  const [selected, setSelected] = useState("red");
  const [mixes, setMixes] = useState<Record<string, Mix>>(() =>
    Object.fromEntries(colors.map(({ key }) => [key, { hue: 0, saturation: 0, luminance: 0 }])),
  );
  const color = colors.find((item) => item.key === selected)!;
  const mix = mixes[selected];
  const change = (key: keyof Mix, value: number) =>
    setMixes((current) => ({ ...current, [selected]: { ...current[selected], [key]: value } }));
  return (
    <AdjustmentSection title="混色器" defaultOpen={false}>
      <div role="group" aria-label="混色器色域" className="flex justify-between gap-0.5">
        {colors.map((item) => (
          <Button
            key={item.key}
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={item.label}
            aria-pressed={selected === item.key}
            onClick={() => setSelected(item.key)}
            className="size-6 rounded-full aria-pressed:bg-foreground/10"
          >
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full"
              style={{
                background: item.color,
                outline: selected === item.key ? `1px solid ${item.color}` : undefined,
                outlineOffset: 2,
              }}
            />
          </Button>
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground">{color.label}</p>
      <AdjustmentSlider
        label="色相"
        ariaLabel={`${color.label}色相`}
        value={mix.hue}
        onChange={(value) => change("hue", value)}
        gradient={`linear-gradient(to right, hsl(${color.hue - 35} 65% 65%), ${color.color}, hsl(${color.hue + 35} 65% 65%))`}
      />
      <AdjustmentSlider
        label="饱和度"
        ariaLabel={`${color.label}饱和度`}
        value={mix.saturation}
        onChange={(value) => change("saturation", value)}
        gradient={`linear-gradient(to right, #a1a1aa, ${color.color})`}
      />
      <AdjustmentSlider
        label="明亮度"
        ariaLabel={`${color.label}明亮度`}
        value={mix.luminance}
        onChange={(value) => change("luminance", value)}
        gradient={`linear-gradient(to right, #3f3f46, ${color.color}, #fafafa)`}
      />
    </AdjustmentSection>
  );
}
