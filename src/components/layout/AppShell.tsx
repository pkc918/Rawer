import type { ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import type { HistoryNavigationProps } from "./HistoryNavigation";

type AppShellProps = {
  children?: ReactNode;
  navigation?: HistoryNavigationProps;
  isHome?: boolean;
  onHome?: () => void;
};

export function AppShell({ children, navigation, isHome = true, onHome }: AppShellProps) {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-shell">
      <Topbar navigation={navigation} />
      <div className="flex min-h-0 min-w-0 flex-1">
        <Sidebar isHome={isHome} onHome={onHome} />
        <div className="flex min-h-0 min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
