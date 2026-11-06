import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Grip, Maximize2, Power, ScanLine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { BeforeAfterIcon } from "@/components/icons/BeforeAfterIcon";
import { AdjustmentChoices } from "@/components/editor/AdjustmentChoices";
import { DetailPreview } from "@/components/editor/DetailPreview";
import {
  fitInspector,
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

export function DetailInspector({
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
  const host = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [before, setBefore] = useState(false);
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
  const label = view === "sharpen" ? "锐化" : "降噪",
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
  useLayoutEffect(() => {
    if (layout.x !== undefined || !anchor || !host.current || !bounds.width || !bounds.height)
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
  }, [anchor, layout.x, bounds, rect.x, rect.y, rect.width, rect.height, onLayoutChange]);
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
    gesture.current = {
      pointerId: event.pointerId,
      kind,
      x: event.clientX,
      y: event.clientY,
      base: rect,
      last: rect,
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
        : { ...g.base, width: g.base.width + dx, height: g.base.height + dy },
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
          role="region"
          aria-label="细节检查窗口"
          className="pointer-events-auto absolute flex flex-col overflow-hidden rounded-xl border border-white/15 bg-background/95 shadow-[0_12px_48px_rgb(0_0_0/0.22)] backdrop-blur-xl"
          style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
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
          <div className="flex h-10 shrink-0 items-center gap-1 border-b border-foreground/8 px-2">
            <div
              role="button"
              tabIndex={0}
              aria-label="移动细节窗口"
              aria-description="拖动标题移动窗口，方向键微调位置"
              className="flex h-full min-w-0 flex-1 cursor-grab touch-none items-center gap-2 rounded-md px-1 text-xs font-medium outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring"
              onPointerDown={(event) => start(event, "move")}
              onPointerMove={move}
              onPointerUp={(event) => finish(event)}
              onPointerCancel={(event) => finish(event, true)}
              onLostPointerCapture={(event) => finish(event, true)}
              onKeyDown={(event) => {
                if (!event.key.startsWith("Arrow")) return;
                event.preventDefault();
                event.stopPropagation();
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
              <Grip className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">细节检查 · {label}</span>
              <span
                aria-label={
                  details.enabled && details[enabledKey] ? `${label}已启用` : `${label}已停用`
                }
                className={
                  details.enabled && details[enabledKey]
                    ? "size-1.5 shrink-0 rounded-full bg-primary"
                    : "size-1.5 shrink-0 rounded-full bg-foreground/20"
                }
              />
            </div>
            <IconTooltip label="关闭细节检查（Esc）">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="关闭细节检查"
                onClick={onClose}
              >
                <X className="size-3.5" />
              </Button>
            </IconTooltip>
          </div>
          <div className="flex h-10 shrink-0 items-center justify-between gap-2 px-3">
            <div className="w-26">
              <AdjustmentChoices
                compact
                label="细节预览倍率"
                options={[
                  { value: "1", label: "100%" },
                  { value: "2", label: "200%" },
                ]}
                value={zoom}
                onChange={onZoomChange}
              />
            </div>
            <div className="flex items-center gap-1">
              <IconTooltip label={`按住查看${label}处理前`}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`按住对比${label}`}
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
              </IconTooltip>
              {view === "sharpen" && (
                <IconTooltip label="查看锐化边缘蒙版，白色参与锐化">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="查看锐化蒙版"
                    aria-pressed={mask}
                    onClick={() => onMaskChange(!mask)}
                  >
                    <ScanLine className="size-3.5" />
                  </Button>
                </IconTooltip>
              )}
              <IconTooltip label={`${details[enabledKey] ? "停用" : "启用"}${label}，保留参数`}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`启用检查中的${label}`}
                  aria-pressed={details.enabled && details[enabledKey]}
                  disabled={!details.enabled}
                  onClick={() => onChange({ [enabledKey]: !details[enabledKey] })}
                >
                  <Power className="size-3.5" />
                </Button>
              </IconTooltip>
            </div>
          </div>
          <DetailPreview
            photo={photo}
            previewFrame={previewFrame}
            info={info}
            point={point}
            zoom={Number(zoom)}
            mask={mask}
            before={before}
            view={view}
            onPointChange={onPointChange}
            onViewportChange={onViewportChange}
          />
          <div className="shrink-0 space-y-1 px-3 py-2 pr-7 text-[10px] text-muted-foreground">
            <p className="truncate tabular-nums">
              {view === "sharpen"
                ? `强度 ${details.sharpening} · 半径 ${details.radius.toFixed(1)} px · 蒙版 ${details.masking}`
                : `明亮度 ${details.luminanceNoise} · 颜色 ${details.colorNoise}`}
            </p>
            <p className="truncate text-[9px]">主图点击定位 · 窗内拖动平移 · Esc 退出</p>
          </div>
          <button
            type="button"
            aria-label="调整细节窗口大小"
            title="拖动调整窗口大小，方向键微调"
            className="absolute right-0 bottom-0 flex size-7 cursor-nwse-resize touch-none items-center justify-center rounded-tl-lg text-muted-foreground outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onPointerDown={(event) => start(event, "resize")}
            onPointerMove={move}
            onPointerUp={(event) => finish(event)}
            onPointerCancel={(event) => finish(event, true)}
            onLostPointerCapture={(event) => finish(event, true)}
            onKeyDown={(event) => {
              if (!event.key.startsWith("Arrow")) return;
              event.preventDefault();
              event.stopPropagation();
              const step = event.shiftKey ? 32 : 8;
              const next = fitInspector(
                {
                  ...rect,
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
            <Maximize2 className="size-3 rotate-90" />
          </button>
        </section>
      )}
    </div>
  );
}
