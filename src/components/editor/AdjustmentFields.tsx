import { useState, type ComponentProps } from "react";
import { AdjustmentSlider } from "@/components/editor/AdjustmentSlider";

export type AdjustmentField = Omit<
  ComponentProps<typeof AdjustmentSlider>,
  "value" | "onChange" | "disabled"
> & {
  key: string;
  defaultValue?: number;
};

export function useAdjustmentValues(controls: readonly AdjustmentField[]) {
  const [values, setValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(controls.map(({ key, defaultValue = 0 }) => [key, defaultValue])),
  );
  const onChange = (key: string, value: number) => {
    setValues((current) => ({ ...current, [key]: value }));
  };
  return { values, onChange };
}

export function AdjustmentFields({
  controls,
  values,
  onChange,
  disabled = false,
}: {
  controls: readonly AdjustmentField[];
  values: Record<string, number>;
  onChange: (key: string, value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3">
      {controls.map(({ key, defaultValue = 0, ...control }) => (
        <AdjustmentSlider
          key={key}
          {...control}
          value={values[key]}
          onChange={(value) => onChange(key, value)}
          onReset={() => onChange(key, defaultValue)}
          disabled={disabled}
        />
      ))}
    </div>
  );
}
