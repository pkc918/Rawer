import { FolderOpen, House } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserMenu } from "./UserMenu";

export type SidebarMenu = "home" | "projects";

export function Sidebar({
  activeMenu = "home",
  onHome,
  onProjects,
}: {
  activeMenu?: SidebarMenu;
  onHome?: () => void;
  onProjects?: () => void;
}) {
  return (
    <aside
      aria-label="应用侧栏"
      className="flex min-h-0 w-13 shrink-0 flex-col items-center justify-between overflow-hidden py-2"
    >
      <nav aria-label="主导航" className="flex flex-col items-center gap-2">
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
      </nav>

      <div aria-label="用户区域" className="flex shrink-0 flex-col items-center">
        <UserMenu />
      </div>
    </aside>
  );
}
