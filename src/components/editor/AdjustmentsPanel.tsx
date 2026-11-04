import { useEffect, useRef } from "react";
import { Bandage, Brush, CircleDot, Crop, Eye, SlidersHorizontal, Square } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const tools = [
  { value: "adjust", label: "调整", Icon: SlidersHorizontal },
  { value: "crop", label: "裁剪", Icon: Crop },
  { value: "heal", label: "修复", Icon: Bandage },
  { value: "brush", label: "画笔", Icon: Brush },
  { value: "linear-gradient", label: "线性渐变", Icon: Square },
  { value: "radial-gradient", label: "径向渐变", Icon: CircleDot },
  { value: "red-eye", label: "红眼", Icon: Eye },
] as const;

export function AdjustmentsPanel({ id, open }: { id: string; open: boolean }) {
  const toolViewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = toolViewport.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientWidth : 1;
      const delta = Math.abs(event.deltaX) >= Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      viewport.scrollLeft += delta * unit;
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <aside
      id={id}
      aria-label="编辑侧栏"
      aria-hidden={!open}
      inert={!open}
      className={cn(
        "island absolute inset-y-1 right-1 z-20 w-(--editor-panel-size) overflow-hidden motion-safe:transition-[translate,opacity] motion-safe:duration-250 motion-safe:ease-in-out",
        open
          ? "translate-x-0 opacity-100"
          : "pointer-events-none translate-x-[calc(100%+0.5rem)] opacity-0",
      )}
    >
      <Tabs defaultValue={tools[0].value} orientation="horizontal" className="h-full min-h-0 gap-0">
        <div className="relative flex shrink-0 items-center py-2.5 pr-17 pl-2.5">
          <div
            ref={toolViewport}
            className="flex h-10 min-w-0 flex-1 touch-pan-x items-center overflow-x-auto overflow-y-hidden overscroll-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <TabsList
              aria-label="编辑工具"
              className="flex w-max shrink-0 justify-start gap-2 rounded-none bg-transparent p-0.5 group-data-[orientation=horizontal]/tabs:h-10"
            >
              {tools.map(({ value, label, Icon }) => (
                <Tooltip key={value}>
                  <TooltipTrigger asChild>
                    <span className="inline-flex shrink-0">
                      <TabsTrigger
                        value={value}
                        aria-label={label}
                        onFocus={(event) => {
                          const viewport = toolViewport.current;
                          if (!viewport) return;
                          const bounds = viewport.getBoundingClientRect();
                          const tab = event.currentTarget.getBoundingClientRect();
                          if (tab.left < bounds.left) viewport.scrollLeft += tab.left - bounds.left;
                          else if (tab.right > bounds.right)
                            viewport.scrollLeft += tab.right - bounds.right;
                        }}
                        className="size-9 flex-none rounded-[10px] p-0 text-muted-foreground hover:bg-zinc-200/80 hover:text-foreground data-[state=active]:bg-zinc-200/80 data-[state=active]:text-foreground data-[state=active]:shadow-none dark:hover:bg-zinc-800 dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-zinc-800"
                      >
                        <Icon aria-hidden="true" className="size-4.5" strokeWidth={2} />
                      </TabsTrigger>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" sideOffset={8}>
                    {label}
                  </TooltipContent>
                </Tooltip>
              ))}
            </TabsList>
          </div>
          <span
            aria-hidden="true"
            className="absolute top-1/2 right-14.5 h-4.5 w-px -translate-y-1/2 bg-foreground/15"
          />
        </div>
        {tools.map(({ value }) => (
          <TabsContent key={value} value={value} className="min-h-0" />
        ))}
      </Tabs>
    </aside>
  );
}
