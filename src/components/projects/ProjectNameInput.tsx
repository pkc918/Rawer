import { useUiText } from "@/i18n/uiText";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function ProjectNameInput({
  name,
  onSave,
  onFinish,
  className,
}: {
  name: string;
  onSave: (name: string) => void;
  onFinish: () => void;
  className?: string;
}) {
  const translateUi = useUiText();
  const [draft, setDraft] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  function finish(save: boolean) {
    if (finished.current) return;
    finished.current = true;
    const trimmed = draft.trim();
    if (save && trimmed && trimmed !== name) onSave(trimmed);
    onFinish();
  }

  return (
    <Input
      ref={input}
      aria-label={translateUi("项目名称")}
      value={draft}
      maxLength={80}
      className={cn("block h-8 rounded-md px-1.5 py-0 font-medium", className)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter" || event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(event.key === "Enter");
        }
      }}
    />
  );
}
