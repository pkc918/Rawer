import type { ReactNode } from "react";
import { Topbar } from "./Topbar";

type AppShellProps = {
  children?: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-zinc-100">
      <Topbar />
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <aside aria-label="应用导航" className="min-h-0 w-13 shrink-0 overflow-hidden" />
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
