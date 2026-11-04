import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";

export function AdjustmentToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-7 items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        className="size-3.5"
      />
      <label htmlFor={id} className="cursor-pointer text-[11px] text-foreground/85">
        {label}
      </label>
    </div>
  );
}
