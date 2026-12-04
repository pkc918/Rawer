import { useUiText } from "@/i18n/uiText";
import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import {
  ChevronDown,
  CircleHelp,
  Grip,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  MoveDiagonal2,
  Power,
  ScanLine,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BeforeAfterIcon } from "@/components/icons/BeforeAfterIcon";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { DetailPreview } from "@/components/editor/DetailPreview";
import {
  defaultInspectorLayout,
  fitInspector,
  inspectorToolbarHeight,
  saveInspectorLayout,
  type DetailView,
  type DetailViewport,
  type InspectorLayout,
} from "@/features/editor/detail-inspector";
import { resolveDetails, type DetailChanges } from "@/features/editor/details";
import type { Point } from "@/features/editor/canvas-viewport";
import type { ProjectPhoto } from "@/features/projects/types";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";
import type { RawPreviewInfo } from "@/features/editor/raw-engine";
import { cn } from "@/lib/utils";

const toolClassName =
  "size-5 rounded-[4px] text-muted-foreground transition-colors hover:bg-foreground/4 hover:text-foreground focus-visible:border-transparent focus-visible:ring-1 focus-visible:ring-foreground/20 data-[state=open]:bg-transparent data-[state=open]:text-foreground data-[state=open]:hover:bg-transparent dark:hover:bg-foreground/6 [&_svg]:stroke-[1.6]";
const menuClassName =
  "min-w-0 rounded-xl border-foreground/10 bg-background/95 p-1 shadow-[0_8px_24px_rgb(0_0_0/0.12)] backdrop-blur-xl";
const menuItemClassName =
  "h-7 gap-2 rounded-md py-0 pl-2 pr-7 text-[11px] font-normal text-foreground/80 outline-none focus:bg-foreground/4 focus:text-foreground data-[highlighted]:bg-foreground/4 data-[state=checked]:text-foreground [&>span:first-child]:right-2 [&>span:first-child]:left-auto [&>span:first-child]:size-3 [&>span:first-child_svg]:size-3 [&>svg]:size-3 [&>svg]:stroke-[1.6]";

export function DetailInspector({
  open,
  photo,
  previewFrame,
  info,
  point,
  view,
  zoom,
  onZoomChange,
  mask,
  layout,
  anchor,
  panelOpen,
  filmstripOpen,
  onPointChange,
  onViewportChange,
  onMaskChange,
  onLayoutChange,
  onChange,
  onClose,
}: {
  open: boolean;
  photo: ProjectPhoto;
  previewFrame?: RawPreviewFrame;
  info?: RawPreviewInfo;
  point: Point;
  view: DetailView;
  zoom: string;
  onZoomChange: (zoom: string) => void;
  mask: boolean;
  layout: InspectorLayout;
  anchor?: Point;
  panelOpen: boolean;
  filmstripOpen: boolean;
  onPointChange: (point: Point) => void;
  onViewportChange: (viewport: DetailViewport) => void;
  onMaskChange: (mask: boolean) => void;
  onLayoutChange: (layout: InspectorLayout) => void;
  onChange: (changes: DetailChanges) => void;
  onClose: () => void;
}) {
  const translateUi = useUiText();
  const host = useRef<HTMLDivElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [before, setBefore] = useState(false);
  const [visible, setVisible] = useState(false);
  const [presence, setPresence] = useState<"entering" | "open" | "closing" | "closed">(
    open ? "entering" : "closed",
  );
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpId = useId();
  const compactLayout = useRef<InspectorLayout | undefined>(undefined);
  const [animating, setAnimating] = useState(false);
  const motionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopMotion = () => {
    clearTimeout(motionTimer.current);
    setAnimating(false);
  };
  const animateNextLayout = () => {
    clearTimeout(motionTimer.current);
    const enabled = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setAnimating(enabled);
    if (enabled) motionTimer.current = setTimeout(() => setAnimating(false), 252);
  };
  useEffect(() => () => clearTimeout(motionTimer.current), []);
  const gesture = useRef<
    | {
        pointerId: number;
        kind: "move" | "resize";
        x: number;
        y: number;
        base: ReturnType<typeof fitInspector>;
        last: ReturnType<typeof fitInspector>;
      }
    | undefined
  >(undefined);
  const rect = fitInspector(layout, bounds),
    details = resolveDetails(photo.adjustments?.details);
  const label = view === "sharpen" ? translateUi("锐化") : translateUi("降噪"),
    enabledKey = view === "sharpen" ? "sharpeningEnabled" : "noiseEnabled";
  useLayoutEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setBounds({
        width: Math.max(0, entry.contentRect.width),
        height: Math.max(0, entry.contentRect.height),
      }),
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const ready = bounds.width > 0 && bounds.height > 0;
  useEffect(() => {
    if (!ready) return;
    let first = 0,
      second = 0,
      timer: ReturnType<typeof setTimeout> | undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(open);
      setPresence(open ? "open" : "closed");
      return;
    }
    if (open) {
      setPresence("entering");
      first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => {
          setVisible(true);
          timer = setTimeout(() => setPresence("open"), 240);
        });
      });
    } else {
      setVisible(false);
      setPresence("closing");
      timer = setTimeout(() => setPresence("closed"), 240);
    }
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      clearTimeout(timer);
    };
  }, [open, ready]);
  useEffect(() => {
    if (open) return;
    setZoomMenuOpen(false);
    setOptionsMenuOpen(false);
    setHelpOpen(false);
    setBefore(false);
  }, [open]);
  useLayoutEffect(() => {
    if (
      !open ||
      layout.manualSize ||
      layout.x !== undefined ||
      !anchor ||
      !host.current ||
      !bounds.width ||
      !bounds.height
    )
      return;
    const hostBounds = host.current.getBoundingClientRect(),
      x = anchor.x - hostBounds.left,
      y = anchor.y - hostBounds.top;
    if (
      x >= rect.x - 16 &&
      x <= rect.x + rect.width + 16 &&
      y >= rect.y - 16 &&
      y <= rect.y + rect.height + 16
    ) {
      const candidates = [
        { ...rect, x: 0 },
        { ...rect, x: 0, y: bounds.height - rect.height },
        { ...rect, y: bounds.height - rect.height },
      ];
      const next = candidates.find(
        (r) => x < r.x - 16 || x > r.x + r.width + 16 || y < r.y - 16 || y > r.y + r.height + 16,
      );
      if (next) onLayoutChange(next);
    }
  }, [
    anchor,
    open,
    layout.x,
    layout.manualSize,
    bounds,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    onLayoutChange,
  ]);
  useEffect(() => {
    const stop = () => {
      setBefore(false);
      const g = gesture.current;
      if (g) {
        gesture.current = undefined;
        onLayoutChange(g.base);
      }
    };
    window.addEventListener("blur", stop);
    return () => window.removeEventListener("blur", stop);
  }, [onLayoutChange]);
  const start = (event: PointerEvent<HTMLElement>, kind: "move" | "resize") => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    // Grab the visible intermediate rectangle when a drag interrupts expansion.
    const live = inspector.current?.getBoundingClientRect(),
      hostBounds = host.current?.getBoundingClientRect();
    const base =
      animating && live && hostBounds
        ? {
            x: live.left - hostBounds.left,
            y: live.top - hostBounds.top,
            width: live.width,
            height: live.height,
            manualSize: true,
          }
        : rect;
    stopMotion();
    if (animating) onLayoutChange(base);
    gesture.current = {
      pointerId: event.pointerId,
      kind,
      x: event.clientX,
      y: event.clientY,
      base,
      last: base,
    };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.x,
      dy = event.clientY - g.y;
    g.last = fitInspector(
      g.kind === "move"
        ? { ...g.base, x: g.base.x + dx, y: g.base.y + dy }
        : { ...g.base, manualSize: true, width: g.base.width + dx, height: g.base.height + dy },
      bounds,
    );
    onLayoutChange(g.last);
  };
  const finish = (event: PointerEvent<HTMLElement>, cancel = false) => {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    if (!cancel) move(event);
    gesture.current = undefined;
    onLayoutChange(cancel ? g.base : g.last);
    saveInspectorLayout(cancel ? g.base : g.last);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return (
    <div
      ref={host}
      className="pointer-events-none absolute top-1 left-1 z-20"
      style={{
        right: panelOpen ? "calc(var(--editor-panel-size) + 0.5rem)" : "0.25rem",
        bottom: filmstripOpen ? "calc(var(--editor-filmstrip-size) + 0.5rem)" : "4rem",
      }}
    >
      {bounds.width > 0 && bounds.height > 0 && (
        <section
          ref={inspector}
          role="region"
          aria-label={translateUi("细节检查窗口")}
          aria-hidden={!open}
          inert={!open}
          data-presence={presence}
          data-layout-motion={animating ? "animating" : "idle"}
          className={cn(
            "absolute flex flex-col overflow-hidden rounded-xl border border-white/15 bg-background/95 shadow-[0_12px_48px_rgb(0_0_0/0.22)] backdrop-blur-xl motion-safe:transition-[opacity,transform] motion-safe:duration-[160ms] motion-safe:ease-out",
            open ? "pointer-events-auto" : "pointer-events-none",
            animating &&
              "motion-safe:transition-[left,top,width,height,opacity,transform] motion-safe:duration-[220ms] motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]",
          )}
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
            opacity: visible ? 1 : 0,
            transform: visible ? "translateY(0)" : "translateY(3px)",
            visibility: presence === "closed" ? "hidden" : "visible",
          }}
          onKeyDown={(event) => {
            if (event.key.startsWith("Arrow")) event.stopPropagation();
          }}
          onKeyDownCapture={(event) => {
            if (event.key === "Escape" && gesture.current) {
              event.preventDefault();
              event.stopPropagation();
              const base = gesture.current.base;
              gesture.current = undefined;
              onLayoutChange(base);
              saveInspectorLayout(base);
            }
          }}
        >
          <div className="flex h-8 shrink-0 items-center gap-0.5 border-b border-foreground/6 px-1.5">
            <div
              role="button"
              tabIndex={0}
              aria-label={translateUi("移动细节窗口")}
              aria-description={translateUi("细节检查 · {{v1}}。拖动移动窗口，方向键微调位置", [
                label,
              ])}
              className="flex h-full min-w-0 flex-1 cursor-grab touch-none items-center gap-1 rounded px-0.5 text-[10px] font-medium outline-none active:cursor-grabbing focus-visible:ring-1 focus-visible:ring-foreground/20"
              onPointerDown={(event) => start(event, "move")}
              onPointerMove={move}
              onPointerUp={(event) => finish(event)}
              onPointerCancel={(event) => finish(event, true)}
              onLostPointerCapture={(event) => finish(event, true)}
              onKeyDown={(event) => {
                if (!event.key.startsWith("Arrow")) return;
                event.preventDefault();
                event.stopPropagation();
                stopMotion();
                const step = event.shiftKey ? 10 : 1;
                const next = fitInspector(
                  {
                    ...rect,
                    x:
                      rect.x +
                      (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
                    y:
                      rect.y +
                      (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0),
                  },
                  bounds,
                );
                onLayoutChange(next);
                saveInspectorLayout(next);
              }}
            >
              <Grip className="size-3 shrink-0 text-muted-foreground/60" />
              {rect.width >= 220 && <span className="truncate">{label}</span>}
            </div>
            <DropdownMenu open={zoomMenuOpen} onOpenChange={setZoomMenuOpen}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-label={translateUi("细节预览倍率：{{v1}}%", [Number(zoom) * 100])}
                  className={cn(
                    toolClassName,
                    "w-10 gap-0.5 px-0 text-[10px] tabular-nums has-[>svg]:px-0",
                  )}
                >
                  {Number(zoom) * 100}%<ChevronDown className="size-2.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={6}
                className={cn(menuClassName, "w-22")}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <DropdownMenuRadioGroup value={zoom} onValueChange={onZoomChange}>
                  <DropdownMenuRadioItem
                    value="1"
                    className={cn(
                      menuItemClassName,
                      "tabular-nums [&>span:first-child_svg]:size-1.5",
                    )}
                  >
                    100%
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem
                    value="2"
                    className={cn(
                      menuItemClassName,
                      "tabular-nums [&>span:first-child_svg]:size-1.5",
                    )}
                  >
                    200%
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={toolClassName}
              aria-label={translateUi("按住对比{{v1}}", [label])}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.focus();
                event.currentTarget.setPointerCapture(event.pointerId);
                setBefore(true);
              }}
              onPointerUp={() => setBefore(false)}
              onPointerCancel={() => setBefore(false)}
              onLostPointerCapture={() => setBefore(false)}
              onBlur={() => setBefore(false)}
              onKeyDown={(event) => {
                if ([" ", "Enter"].includes(event.key)) {
                  event.preventDefault();
                  setBefore(true);
                }
              }}
              onKeyUp={(event) => {
                if ([" ", "Enter"].includes(event.key)) {
                  event.preventDefault();
                  setBefore(false);
                }
              }}
            >
              <BeforeAfterIcon className="size-3.5" />
            </Button>

            <DropdownMenu
              open={optionsMenuOpen}
              onOpenChange={(open) => {
                setOptionsMenuOpen(open);
                if (!open) setHelpOpen(false);
              }}
            >
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={translateUi("细节检查选项")}
                  className={toolClassName}
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={6}
                className={cn(menuClassName, "w-48")}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <DropdownMenuLabel className="px-2 pt-1.5 pb-0 text-[10px] font-medium text-muted-foreground">
                  {label}
                </DropdownMenuLabel>
                <div className="px-2 pt-0.5 pb-1.5 text-[10px] leading-4 text-muted-foreground/80 tabular-nums">
                  {view === "sharpen"
                    ? translateUi("强度 {{v1}} · 半径 {{v2}} px · 蒙版 {{v3}}", [
                        details.sharpening,
                        details.radius.toFixed(1),
                        details.masking,
                      ])
                    : translateUi("明亮度 {{v1}} · 颜色 {{v2}}", [
                        details.luminanceNoise,
                        details.colorNoise,
                      ])}
                </div>
                <DropdownMenuSeparator className="mx-1 my-1 bg-foreground/6" />
                {view === "sharpen" && (
                  <DropdownMenuCheckboxItem
                    checked={mask}
                    onCheckedChange={onMaskChange}
                    className={menuItemClassName}
                  >
                    <ScanLine />
                    {translateUi("查看锐化蒙版")}
                  </DropdownMenuCheckboxItem>
                )}
                <DropdownMenuCheckboxItem
                  checked={details.enabled && details[enabledKey]}
                  disabled={!details.enabled}
                  onCheckedChange={(enabled) => onChange({ [enabledKey]: enabled })}
                  className={menuItemClassName}
                >
                  <Power />
                  {translateUi("启用")}
                  {label}
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator className="mx-1 my-1 bg-foreground/6" />
                <DropdownMenuItem
                  className={cn(menuItemClassName, "pr-2 text-muted-foreground")}
                  aria-expanded={helpOpen}
                  aria-controls={helpId}
                  onSelect={(event) => {
                    event.preventDefault();
                    setHelpOpen((open) => !open);
                  }}
                >
                  <CircleHelp />
                  {translateUi("操作说明")}
                  <ChevronDown
                    className={cn(
                      "ml-auto size-2.5 transition-transform",
                      helpOpen && "rotate-180",
                    )}
                  />
                </DropdownMenuItem>
                {helpOpen && (
                  <div
                    id={helpId}
                    role="region"
                    aria-label={translateUi("细节检查操作说明")}
                    className="space-y-1 px-2 pt-1 pb-2 text-[10px] leading-4 text-muted-foreground"
                  >
                    <p>{translateUi("主图点击定位 · 窗内拖动平移")}</p>
                    <p>{translateUi("方向键微调 · Home 回到中心")}</p>
                    <p>{translateUi("Space 拖动画布 · Esc 退出")}</p>
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={
                layout.manualSize ? translateUi("收起细节窗口") : translateUi("放大细节窗口")
              }
              className={toolClassName}
              onClick={() => {
                const next: InspectorLayout = layout.manualSize
                  ? {
                      ...(compactLayout.current ?? layout),
                      width: defaultInspectorLayout.width,
                      height: defaultInspectorLayout.height,
                      manualSize: undefined,
                    }
                  : { ...layout, width: 400, height: 432, manualSize: true };
                compactLayout.current = layout.manualSize ? undefined : { ...layout, ...rect };
                animateNextLayout();
                onLayoutChange(next);
                saveInspectorLayout(next);
              }}
            >
              {layout.manualSize ? (
                <Minimize2 className="size-3" />
              ) : (
                <Maximize2 className="size-3" />
              )}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={translateUi("关闭细节检查")}
              className={toolClassName}
              onClick={onClose}
            >
              <X className="size-3.5" />
            </Button>
          </div>
          <DetailPreview
            active={open}
            photo={photo}
            previewFrame={previewFrame}
            info={info}
            point={point}
            zoom={Number(zoom)}
            animating={animating}
            targetSize={{
              width: Math.max(1, rect.width - 2),
              height: Math.max(1, rect.height - inspectorToolbarHeight - 2),
            }}
            mask={mask}
            before={before}
            view={view}
            onPointChange={onPointChange}
            onViewportChange={onViewportChange}
          />
          <button
            type="button"
            aria-label={translateUi("调整细节窗口大小")}
            aria-description={translateUi("拖动调整窗口大小，方向键微调")}
            className="absolute right-0 bottom-0 flex size-5 cursor-nwse-resize touch-none items-center justify-center rounded-tl-md bg-black/25 text-white/80 outline-none hover:bg-black/45 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onPointerDown={(event) => start(event, "resize")}
            onPointerMove={move}
            onPointerUp={(event) => finish(event)}
            onPointerCancel={(event) => finish(event, true)}
            onLostPointerCapture={(event) => finish(event, true)}
            onKeyDown={(event) => {
              if (!event.key.startsWith("Arrow")) return;
              event.preventDefault();
              event.stopPropagation();
              stopMotion();
              const step = event.shiftKey ? 32 : 8;
              const next = fitInspector(
                {
                  ...rect,
                  manualSize: true,
                  width:
                    rect.width +
                    (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
                  height:
                    rect.height +
                    (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0),
                },
                bounds,
              );
              onLayoutChange(next);
              saveInspectorLayout(next);
            }}
          >
            <MoveDiagonal2 className="size-3" />
          </button>
        </section>
      )}
    </div>
  );
}
