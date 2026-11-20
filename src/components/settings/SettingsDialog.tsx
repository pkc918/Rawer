import { useState } from "react";
import { Blocks, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ModelSettings } from "./ModelSettings";

export function SettingsDialog({
  open,
  onOpenChange,
  onRestoreFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestoreFocus: () => void;
}) {
  const [search, setSearch] = useState("");
  const matches = "供应商 模型配置 api key 厂商".includes(search.trim().toLowerCase());

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setSearch("");
      }}
    >
      <DialogContent
        className="h-[min(720px,calc(100dvh-3rem))] max-w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-3xl border-border/60 p-0 shadow-[0_24px_80px_rgb(0_0_0/0.18)] duration-250 ease-out data-[state=closed]:duration-150 motion-reduce:animate-none sm:max-w-[1120px] md:grid-cols-[240px_minmax(0,1fr)] md:grid-rows-1"
        overlayClassName="bg-black/15 backdrop-blur-sm duration-250 data-[state=closed]:duration-150 motion-reduce:animate-none dark:bg-black/40"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById("settings-models-heading")?.focus();
        }}
      >
        <aside className="flex min-h-0 flex-col border-b bg-muted/35 px-3 py-5 md:border-r md:border-b-0 md:py-6">
          <DialogTitle className="px-3 text-base font-semibold">设置</DialogTitle>
          <DialogDescription className="sr-only">
            管理 Rawer 中已添加的供应商和 API Key。
          </DialogDescription>
          <div className="relative mt-5">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 left-3 size-3.5 text-muted-foreground"
            />
            <Input
              aria-label="搜索设置"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索设置"
              className="rounded-full bg-transparent pl-8 text-xs shadow-none"
            />
          </div>
          <nav aria-label="设置分类" className="mt-5">
            <p className="mb-2 px-3 text-[11px] text-muted-foreground">应用</p>
            {matches ? (
              <Button
                id="settings-models-nav"
                type="button"
                variant="secondary"
                aria-current="page"
                aria-controls="settings-models-content"
                className="h-9 w-full justify-start gap-2.5 rounded-xl px-3 text-xs font-medium"
                onClick={() => {
                  document.getElementById("settings-models-heading")?.focus();
                }}
              >
                <Blocks aria-hidden="true" className="size-4" strokeWidth={1.6} />
                供应商
              </Button>
            ) : (
              <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
                没有匹配的设置
              </p>
            )}
          </nav>
        </aside>
        <ScrollArea className="min-h-0 min-w-0" id="settings-models-content">
          <div className="px-5 py-7 sm:px-8 md:py-9">
            <ModelSettings />
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
