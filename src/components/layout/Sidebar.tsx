import { FolderOpen, House, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserMenu } from "./UserMenu";

export type SidebarMenu = "home" | "projects" | "editor";

export function Sidebar({
  activeMenu = "home",
  onHome,
  onProjects,
  onEdit,
}: {
  activeMenu?: SidebarMenu;
  onHome?: () => void;
  onProjects?: () => void;
  onEdit?: () => void;
}) {
  return (
    <aside
      aria-label="应用侧栏"
      className="flex min-h-0 w-13 shrink-0 flex-col items-center justify-between overflow-hidden py-2"
    >
      <nav aria-label="主导航" className="flex flex-col items-center gap-2 pl-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label="首页"
              aria-current={activeMenu === "home" ? "page" : undefined}
              onClick={onHome}
              className="size-9"
            >
              <House aria-hidden="true" className="size-4.5" strokeWidth={2} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            首页
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label="项目"
              aria-current={activeMenu === "projects" ? "page" : undefined}
              onClick={onProjects}
              className="size-9"
            >
              <FolderOpen aria-hidden="true" className="size-4.5" strokeWidth={2} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            项目
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label="编辑"
              aria-current={activeMenu === "editor" ? "page" : undefined}
              onClick={onEdit}
              className="size-9"
            >
              <SlidersHorizontal aria-hidden="true" className="size-4.5" strokeWidth={2} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            编辑
          </TooltipContent>
        </Tooltip>
      </nav>

      <div aria-label="用户区域" className="flex shrink-0 flex-col items-center pl-1.5">
        <UserMenu />
      </div>
    </aside>
  );
}
