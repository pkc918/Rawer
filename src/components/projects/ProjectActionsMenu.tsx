import { useRef } from "react";
import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type ProjectActionsMenuProps = {
  projectName: string;
  onRename: () => void;
  onDelete: () => void;
  className?: string;
};

export function ProjectActionsMenu({
  projectName,
  onRename,
  onDelete,
  className,
}: ProjectActionsMenuProps) {
  const restoreFocus = useRef(true);
  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (open) restoreFocus.current = true;
      }}
    >
      <IconTooltip label="项目操作" className={className}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="toolbar"
            size="icon"
            aria-label={`项目操作：${projectName}`}
            className="size-7 bg-background/80 backdrop-blur-sm"
          >
            <Ellipsis aria-hidden="true" className="size-4" />
          </Button>
        </DropdownMenuTrigger>
      </IconTooltip>
      <DropdownMenuContent
        align="end"
        className="min-w-36 rounded-xl"
        onCloseAutoFocus={(event) => {
          if (!restoreFocus.current) event.preventDefault();
        }}
      >
        <DropdownMenuItem
          className="rounded-lg"
          onSelect={() => {
            restoreFocus.current = false;
            onRename();
          }}
        >
          <Pencil aria-hidden="true" className="size-3.5" />
          重命名
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          className="rounded-lg"
          onSelect={() => {
            restoreFocus.current = false;
            onDelete();
          }}
        >
          <Trash2 aria-hidden="true" className="size-3.5" />
          删除项目
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
