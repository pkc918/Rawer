import { useRef } from "react";
import { AdjustmentSlider } from "./AdjustmentSlider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Check, RotateCcw, Lock, Unlock, ArrowLeftRight, Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  defaultCrop,
  setCropAspect,
  fitCropRotation,
  type CropSettings,
} from "@/features/editor/crop";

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
  return (
    <section aria-label="裁剪设置" className="space-y-5 p-4 pt-16">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">裁剪</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="重置裁剪"
          disabled={disabled}
          onClick={() => {
            angleBase.current = undefined;
            onStraighteningChange?.(false);
            onChange({ ...defaultCrop });
          }}
        >
          <RotateCcw className="size-4" />
        </Button>
      </div>
      <div className="space-y-2">
        <p className="text-[11px] text-muted-foreground">宽高比</p>
        <div className="flex items-center gap-1">
          <Select
            value={preset}
            disabled={disabled}
            onValueChange={(key) =>
              onChange(
                setCropAspect(
                  values,
                  key === "free" ? null : key === "original" ? imageAspect : Number(key),
                  imageAspect,
                ),
              )
            }
          >
            <SelectTrigger aria-label="裁剪宽高比" className="min-w-0 flex-1 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="free">自由比例</SelectItem>
              {presets.map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
              {preset === "custom" && (
                <SelectItem value="custom" disabled>
                  自定义比例
                </SelectItem>
              )}
            </SelectContent>
          </Select>
          <Button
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
          >
            {values.locked ? <Lock className="size-4" /> : <Unlock className="size-4" />}
          </Button>
          <Button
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
          >
            <ArrowLeftRight className="size-4" />
          </Button>
        </div>
      </div>
      <div
        className="space-y-3"
        onPointerDownCapture={() => {
          angleBase.current = values;
        }}
      >
        <AdjustmentSlider
          label="角度"
          ariaLabel="裁剪角度"
          value={values.angle}
          min={-45}
          max={45}
          step={0.1}
          decimals={1}
          unit="°"
          centered
          disabled={disabled}
          onChange={changeAngle}
          onCommit={(angle) => {
            changeAngle(angle);
            angleBase.current = undefined;
          }}
          onCancel={() => {
            angleBase.current = undefined;
          }}
          onReset={() => changeAngle(0)}
        />
        <Button
          variant="outline"
          className="w-full text-xs"
          disabled={disabled}
          aria-pressed={straightening}
          onClick={() => onStraighteningChange?.(!straightening)}
        >
          <Ruler className="size-4" />
          {straightening ? "取消拉直" : "拉直工具"}
        </Button>
        {straightening && (
          <p role="status" className="text-[11px] leading-5 text-muted-foreground">
            沿照片中的水平线或垂直线拖动，松开后自动拉直。
          </p>
        )}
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
