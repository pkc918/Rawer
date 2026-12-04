import { FolderOpen, House, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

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
  const { t } = useTranslation();
  return (
    <aside
      aria-label={t("navigation.sidebar")}
      className="flex min-h-0 w-13 shrink-0 flex-col items-center justify-between overflow-hidden py-2"
    >
      <nav aria-label={t("navigation.main")} className="flex flex-col items-center gap-2 pl-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={t("navigation.home")}
              aria-current={activeMenu === "home" ? "page" : undefined}
              onClick={onHome}
              className="size-9"
            >
              <House aria-hidden="true" className="size-4.5" strokeWidth={2} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {t("navigation.home")}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={t("navigation.projects")}
              aria-current={activeMenu === "projects" ? "page" : undefined}
              onClick={onProjects}
              className="size-9"
            >
              <FolderOpen aria-hidden="true" className="size-4.5" strokeWidth={2} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {t("navigation.projects")}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={t("navigation.editor")}
              aria-current={activeMenu === "editor" ? "page" : undefined}
              onClick={onEdit}
              className="size-9"
            >
              <SlidersHorizontal aria-hidden="true" className="size-4.5" strokeWidth={2} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {t("navigation.editor")}
          </TooltipContent>
        </Tooltip>
      </nav>

      <div className="shrink-0 pl-1.5">
        <SettingsDialog />
      </div>
    </aside>
  );
}
