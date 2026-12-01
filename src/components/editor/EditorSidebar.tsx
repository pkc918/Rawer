import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EditorSidebar({
  id,
  label,
  open,
  children,
}: {
  id: string;
  label: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "absolute inset-y-1 right-1 z-20 min-w-0 w-(--editor-panel-size) motion-safe:transition-[translate,opacity] motion-safe:duration-300 motion-safe:ease-in-out",
        open
          ? "translate-x-0 opacity-100"
          : "pointer-events-none translate-x-[calc(100%+0.5rem)] opacity-0",
      )}
    >
      <aside
        id={id}
        aria-label={label}
        aria-hidden={!open}
        inert={!open}
        className="island relative z-10 flex h-full min-w-0 flex-col overflow-hidden"
      >
        {children}
      </aside>
    </div>
  );
}
