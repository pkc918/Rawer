import type { ReactNode } from "react";
import { Sidebar, type SidebarMenu } from "./Sidebar";
import { Topbar } from "./Topbar";
import type { HistoryNavigationProps } from "./HistoryNavigation";

type AppShellProps = {
  children?: ReactNode;
  navigation?: HistoryNavigationProps;
  projectName?: string;
  activeMenu?: SidebarMenu;
  onHome?: () => void;
  onProjects?: () => void;
  onEdit?: () => void;
};

export function AppShell({
  children,
  navigation,
  projectName,
  activeMenu = "home",
  onHome,
  onProjects,
  onEdit,
}: AppShellProps) {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-shell">
      <Topbar navigation={navigation} projectName={projectName} />
      <div className="flex min-h-0 min-w-0 flex-1">
        <Sidebar activeMenu={activeMenu} onHome={onHome} onProjects={onProjects} onEdit={onEdit} />
        <div className="flex min-h-0 min-w-0 flex-1 p-1.5">{children}</div>
      </div>
    </div>
  );
}
