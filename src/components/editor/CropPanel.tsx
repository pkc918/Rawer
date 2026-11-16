import { Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { defaultCrop, type CropSettings } from "@/features/editor/crop";

export function CropPanel({
  values,
  disabled,
  onChange,
  onDone,
  grid,
  onGridChange,
}: {
  values: CropSettings;
  disabled: boolean;
  onChange: (values: CropSettings) => void;
  onDone: () => void;
  grid: boolean;
  onGridChange: (value: boolean) => void;
}) {
  return (
    <section aria-label="裁剪设置" className="space-y-5 p-4 pt-16">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">裁剪</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="重置裁剪"
          disabled={disabled}
          onClick={() => onChange({ ...defaultCrop })}
        >
          <RotateCcw className="size-4" />
        </Button>
      </div>
      <div className="rounded-lg bg-foreground/3 p-3 text-xs leading-6 text-muted-foreground">
        保留区域：{Math.round(values.width * 100)}% × {Math.round(values.height * 100)}%
      </div>
      <Button
        variant="outline"
        className="w-full text-xs"
        aria-pressed={grid}
        onClick={() => onGridChange(!grid)}
      >
        三分线{grid ? "：显示" : "：隐藏"}
      </Button>
      <Button className="w-full" disabled={disabled} onClick={onDone}>
        <Check className="size-4" />
        完成裁剪
      </Button>
      <p className="text-[11px] leading-5 text-muted-foreground">
        裁剪保留完整原片，随时可重新调整。Enter 完成，Esc 返回调整。
      </p>
    </section>
  );
}
