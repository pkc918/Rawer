import { ChevronDown, Columns2, RotateCcw, SlidersHorizontal, Sun, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import { defaultAdjustments } from "../editor-state";

const controls = [
  { key: "exposure", label: "曝光", min: -2, max: 2, step: 0.05 },
  { key: "contrast", label: "对比度", min: -100, max: 100, step: 1 },
  { key: "saturation", label: "饱和度", min: -100, max: 100, step: 1 },
] as const;

export function AdjustmentsPanel({
  photo,
  dimensions,
  onChange,
  original,
  onToggleOriginal,
}: {
  photo: ProjectPhoto;
  dimensions?: { width: number; height: number };
  onChange: (adjustments: PhotoAdjustments) => void;
  original: boolean;
  onToggleOriginal: () => void;
}) {
  const adjustments = photo.adjustments ?? defaultAdjustments;
  const extension = photo.name.split(".").pop()?.toUpperCase() || "IMAGE";
  const changed = Object.values(adjustments).some(Boolean);
  return (
    <aside
      aria-label="照片调整参数"
      className="flex h-full w-60 min-h-0 shrink-0 flex-col overflow-hidden rounded-t-2xl bg-background lg:w-72"
    >
      <div className="flex h-12 shrink-0 items-center justify-between px-5">
        <h2 className="flex items-center gap-2 text-xs font-medium">
          <SlidersHorizontal aria-hidden="true" className="size-3.5" />
          调整
        </h2>
        <div className="flex items-center gap-1">
          <Button
            variant="toolbar"
            size="icon"
            aria-label="对比原图"
            aria-pressed={original}
            data-state={original ? "open" : "closed"}
            onClick={onToggleOriginal}
            className="size-7"
          >
            <Columns2 aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            variant="toolbar"
            size="icon"
            aria-label="重置当前照片参数"
            disabled={!changed}
            onClick={() => onChange({ ...defaultAdjustments })}
            className="size-7"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
        <div className="px-5 py-4">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground">文件格式</span>
            <span>{extension}</span>
          </div>
          {dimensions && (
            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">尺寸</span>
              <span className="tabular-nums">
                {dimensions.width} × {dimensions.height}
              </span>
            </div>
          )}
        </div>
        {[
          { title: "光线", Icon: Sun, keys: ["exposure", "contrast"] },
          { title: "颜色", Icon: Palette, keys: ["saturation"] },
        ].map(({ title, Icon, keys }) => (
          <details key={title} open className="group/section px-5">
            <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-xs font-medium [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2">
                <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                {title}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-3.5 text-muted-foreground transition-transform group-open/section:rotate-180"
              />
            </summary>
            <div className="space-y-6 pt-1 pb-6">
              {controls
                .filter((control) => keys.includes(control.key))
                .map(({ key, label, min, max, step }) => (
                  <div key={key}>
                    <div className="mb-3 flex items-center justify-between text-[11px]">
                      <label id={`adjustment-${key}`}>{label}</label>
                      <output className="tabular-nums text-muted-foreground">
                        {key === "exposure" ? adjustments[key].toFixed(2) : adjustments[key]}
                      </output>
                    </div>
                    <Slider
                      disabled={!photo.previewUrl}
                      aria-labelledby={`adjustment-${key}`}
                      min={min}
                      max={max}
                      step={step}
                      value={[adjustments[key]]}
                      onValueChange={([value]) => onChange({ ...adjustments, [key]: value })}
                    />
                  </div>
                ))}
            </div>
          </details>
        ))}
      </ScrollArea>
    </aside>
  );
}
