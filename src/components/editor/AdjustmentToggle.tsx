import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { useUiText } from "@/i18n/uiText";

export function AdjustmentToggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const translateUi = useUiText();
  const id = useId();
  return (
    <div className="flex min-h-7 items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onChange(value === true)}
        className="size-3.5"
      />
      <label
        htmlFor={id}
        className={`text-[11px] text-foreground/85 ${disabled ? "cursor-default opacity-40" : "cursor-pointer"}`}
      >
        {translateUi(label)}
      </label>
    </div>
  );
}
