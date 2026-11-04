import type { ReactNode } from "react";
import type { EditorMode } from "@/features/editor/editor-state";
import { Sidebar, type SidebarMenu } from "./Sidebar";
import { Topbar } from "./Topbar";
import type { HistoryNavigationProps } from "./HistoryNavigation";

type AppShellProps = {
  children?: ReactNode;
  navigation?: HistoryNavigationProps;
  projectName?: string;
  editorMode?: EditorMode;
  onEditorModeChange?: (mode: EditorMode) => void;
  activeMenu?: SidebarMenu;
  onHome?: () => void;
  onProjects?: () => void;
  onEdit?: () => void;
};

export function AppShell({
  children,
  navigation,
  projectName,
  editorMode,
  onEditorModeChange,
  activeMenu = "home",
  onHome,
  onProjects,
  onEdit,
}: AppShellProps) {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-shell">
      <Topbar
        navigation={navigation}
        projectName={projectName}
        editorMode={editorMode}
        onEditorModeChange={onEditorModeChange}
      />
      <div className="flex min-h-0 min-w-0 flex-1">
        <Sidebar activeMenu={activeMenu} onHome={onHome} onProjects={onProjects} onEdit={onEdit} />
        <div className="flex min-h-0 min-w-0 flex-1 p-1.5">{children}</div>
      </div>
    </div>
  );
}
