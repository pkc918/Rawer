import { useRef, useState } from "react";
import { ChevronRight, LifeBuoy, LogOut, Send, Settings, UserRound } from "lucide-react";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <IconTooltip label="用户菜单" side="right">
          <DropdownMenuTrigger asChild>
            <Button
              ref={trigger}
              type="button"
              variant="toolbar"
              size="icon"
              aria-label="用户"
              className="size-9 p-1 focus-visible:ring-0"
            >
              <Avatar className="size-7" aria-hidden="true">
                <AvatarFallback className="bg-teal-600 text-white">
                  <UserRound className="size-4" strokeWidth={1.8} />
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
        </IconTooltip>

        <DropdownMenuContent
          aria-label="用户菜单"
          side="right"
          align="end"
          sideOffset={12}
          collisionPadding={8}
          className="w-60 rounded-2xl border-zinc-200/80 p-2 shadow-[0_8px_32px_rgb(0_0_0/0.12)] dark:border-border"
          onCloseAutoFocus={(event) => {
            if (settingsOpen) event.preventDefault();
          }}
        >
          <DropdownMenuLabel className="flex items-center gap-2.5 px-2 py-2 font-normal">
            <Avatar className="size-8" aria-hidden="true">
              <AvatarFallback className="bg-teal-600 text-white">
                <UserRound className="size-4" strokeWidth={1.8} />
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="text-sm font-medium">用户</div>
              <div className="text-xs text-muted-foreground">Rawer</div>
            </div>
          </DropdownMenuLabel>

          <DropdownMenuSeparator className="mx-1 my-1.5" />
          <DropdownMenuGroup>
            <DropdownMenuItem className="gap-2.5 rounded-lg py-2">
              <Send aria-hidden="true" className="size-4" />
              邀请好友
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => setSettingsOpen(true)}
              className="gap-2.5 rounded-lg py-2"
            >
              <Settings aria-hidden="true" className="size-4" />
              设置
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator className="mx-1 my-1.5" />
          <DropdownMenuGroup>
            <DropdownMenuItem className="gap-2.5 rounded-lg py-2">
              <LifeBuoy aria-hidden="true" className="size-4" />
              帮助
              <ChevronRight aria-hidden="true" className="ml-auto size-4" />
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2.5 rounded-lg py-2">
              <LogOut aria-hidden="true" className="size-4" />
              退出登录
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onRestoreFocus={() => trigger.current?.focus()}
      />
    </>
  );
}
