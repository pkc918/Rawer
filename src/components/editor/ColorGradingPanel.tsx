import { useRef, useState, type PointerEvent } from "react";
import { AdjustmentSection } from "@/components/editor/AdjustmentSection";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";

const ranges = [
  { value: "shadows", label: "阴影" },
  { value: "midtones", label: "中间调" },
  { value: "highlights", label: "高光" },
  { value: "global", label: "全局" },
];
type Grade = { hue: number; saturation: number; luminance: number };
const hueGradient =
  "linear-gradient(to right, #e76a68, #daca60, #6cba79, #5dbdbb, #6a86dc, #ca78bc, #e76a68)";

export function ColorGradingPanel() {
  const [range, setRange] = useState("shadows");
  const [grades, setGrades] = useState<Record<string, Grade>>(() =>
    Object.fromEntries(ranges.map(({ value }) => [value, { hue: 0, saturation: 0, luminance: 0 }])),
  );
  const [blending, setBlending] = useState(50);
  const [balance, setBalance] = useState(0);
  const dragging = useRef(false);
  const grade = grades[range];
  const label = ranges.find((item) => item.value === range)!.label;
  const change = (patch: Partial<Grade>) =>
    setGrades((current) => ({ ...current, [range]: { ...current[range], ...patch } }));
  const moveWheel = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - bounds.left - bounds.width / 2;
    const dy = event.clientY - bounds.top - bounds.height / 2;
    const saturation = Math.min(
      100,
      Math.round((Math.hypot(dx, dy) / (bounds.width * 0.45)) * 100),
    );
    const hue = (Math.round((Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360;
    change({ hue: saturation ? hue : grade.hue, saturation });
  };
  const angle = (grade.hue * Math.PI) / 180;

  return (
    <AdjustmentSection title="颜色分级" defaultOpen={false}>
      <AdjustmentChoices label="颜色分级范围" options={ranges} value={range} onChange={setRange} />
      <div className="py-2">
        <div
          role="slider"
          tabIndex={0}
          aria-label={`${label}颜色轮`}
          aria-description="左右方向键调整色相，上下方向键调整饱和度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={grade.saturation}
          aria-valuetext={`色相 ${grade.hue} 度，饱和度 ${grade.saturation}%`}
          className="relative mx-auto size-36 touch-none rounded-full outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
          style={{
            background:
              "radial-gradient(circle, #fafafa 0%, rgb(250 250 250 / 0) 72%), conic-gradient(from 90deg, #e95b5b, #e8de58, #62cd72, #58cdd1, #627be4, #cf6bd1, #e95b5b)",
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.focus();
            dragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            moveWheel(event);
          }}
          onPointerMove={(event) => {
            if (dragging.current) moveWheel(event);
          }}
          onPointerUp={(event) => {
            dragging.current = false;
            event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
          onLostPointerCapture={() => {
            dragging.current = false;
          }}
          onDoubleClick={() => change({ saturation: 0 })}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 10 : 1;
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              change({
                hue: (grade.hue + (event.key === "ArrowRight" ? step : -step) + 360) % 360,
              });
            } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              change({
                saturation: Math.max(
                  0,
                  Math.min(100, grade.saturation + (event.key === "ArrowUp" ? step : -step)),
                ),
              });
            } else if (event.key === "Home" || event.key === "End") {
              event.preventDefault();
              change({ saturation: event.key === "Home" ? 0 : 100 });
            }
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"
            style={{
              left: `${50 + Math.cos(angle) * grade.saturation * 0.45}%`,
              top: `${50 + Math.sin(angle) * grade.saturation * 0.45}%`,
              background: `hsl(${grade.hue} ${grade.saturation}% 60%)`,
            }}
          />
        </div>
      </div>
      <AdjustmentSlider
        label="色相"
        ariaLabel={`${label}分级色相`}
        value={grade.hue}
        min={0}
        max={359}
        onChange={(hue) => change({ hue })}
        gradient={hueGradient}
      />
      <AdjustmentSlider
        label="饱和度"
        ariaLabel={`${label}分级饱和度`}
        value={grade.saturation}
        min={0}
        onChange={(saturation) => change({ saturation })}
        gradient={`linear-gradient(to right, #a1a1aa, hsl(${grade.hue} 65% 65%))`}
      />
      <AdjustmentSlider
        label="明亮度"
        ariaLabel={`${label}分级明亮度`}
        value={grade.luminance}
        onChange={(luminance) => change({ luminance })}
      />
      <div className="space-y-3 pt-2">
        <AdjustmentSlider
          label="混合"
          ariaLabel="颜色分级混合"
          value={blending}
          min={0}
          onChange={setBlending}
        />
        <AdjustmentSlider
          label="平衡"
          ariaLabel="颜色分级平衡"
          value={balance}
          onChange={setBalance}
        />
      </div>
    </AdjustmentSection>
  );
}
