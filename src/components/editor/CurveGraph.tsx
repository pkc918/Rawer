import { useUiText } from "@/i18n/uiText";
import { useEffect, useRef, useState } from "react";
import { MoveVertical } from "lucide-react";
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import {
  curveGraphPath,
  evaluateCurve,
  evaluateParametric,
  linearCurve,
  curveRegions,
  curveRegionLabels,
  resolveCurves,
  type CurveChannel,
  type CurvePoint,
  type CurveSettings,
} from "@/features/editor/curves";
import type { PhotoAnalysis } from "@/features/editor/use-photo-analysis";

const clamp = (v: number, min = 0, max = 255) => Math.max(min, Math.min(max, Math.round(v)));
const colors = { rgb: "#e4e4e7", red: "#f87171", green: "#4ade80", blue: "#60a5fa" };
type Drag = {
  start: CurveSettings;
  last: CurveSettings;
  index: number;
  x: number;
  y: number;
  point?: CurvePoint;
  amount?: number;
};

export function CurveGraph({
  curves,
  channel,
  mode,
  selected,
  onSelected,
  onChange,
  onPreview,
  disabled,
  analysis,
  sampleInput,
}: {
  curves: CurveSettings;
  channel: CurveChannel;
  mode: "point" | "parametric";
  selected: number;
  onSelected: (index: number) => void;
  onChange: (curves: CurveSettings) => void;
  onPreview: (curves?: CurveSettings) => void;
  disabled: boolean;
  analysis?: PhotoAnalysis;
  sampleInput?: number;
}) {
  const translateUi = useUiText();
  const drag = useRef<Drag | undefined>(undefined);
  const [contextPoint, setContextPoint] = useState<number>();
  const [hoveredRegion, setHoveredRegion] = useState<number>();
  const [hover, setHover] = useState<{ x: number; pointIndex?: number; nearCurve?: boolean }>();
  const [focusedPoint, setFocusedPoint] = useState<number>();
  const [isDragging, setIsDragging] = useState(false);
  const preview = useRef(onPreview);
  preview.current = onPreview;
  useEffect(() => () => preview.current(), []);
  const points = curves[channel];
  function hitPoint(x: number, y: number, radius: number) {
    let best = -1,
      distance = radius;
    points.forEach((point, index) => {
      const d = Math.hypot(point.x - x, point.y - y);
      if (d <= distance) {
        best = index;
        distance = d;
      }
    });
    return best;
  }
  function showHover(p: { x: number; y: number }, radius: number) {
    if (disabled || p.x < 0 || p.x > 255 || p.y < 0 || p.y > 255) {
      setHover(undefined);
      setHoveredRegion(undefined);
      return;
    }
    if (mode === "parametric") {
      setHoveredRegion([...curves.parametric.splits, 255].findIndex((x) => p.x <= x));
      setHover({ x: clamp(p.x) });
    } else {
      const index = hitPoint(p.x, p.y, radius);
      const x = clamp(p.x),
        nearCurve =
          points.length < 32 &&
          x > points[0].x &&
          x < points[points.length - 1].x &&
          !points.some((point) => point.x === x) &&
          Math.abs(p.y - evaluateCurve(points, x)) <= radius;
      setHover(
        index >= 0 ? { x, pointIndex: index } : nearCurve ? { x, nearCurve: true } : undefined,
      );
    }
  }
  function position(event: { currentTarget: SVGSVGElement; clientX: number; clientY: number }) {
    const b = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - b.left) / b.width) * 271 - 8,
      y: 255 - (((event.clientY - b.top) / b.height) * 271 - 8),
    };
  }
  function end(cancel = false) {
    const current = drag.current;
    drag.current = undefined;
    if (!current) return;
    setIsDragging(false);
    if (cancel) {
      setHover(undefined);
      setHoveredRegion(undefined);
    }
    if (!cancel && JSON.stringify(current.last) !== JSON.stringify(current.start))
      onChange(current.last);
    onPreview();
  }
  function remove(index: number) {
    if (disabled || index <= 0 || index >= points.length - 1) return;
    setHover(undefined);
    setFocusedPoint(undefined);
    const next = resolveCurves(curves);
    next[channel].splice(index, 1);
    onSelected(index - 1);
    onChange(next);
  }
  const activeRegion = isDragging ? drag.current?.index : hoveredRegion;
  const regionKey =
    mode === "parametric" && activeRegion !== undefined ? curveRegions[activeRegion] : undefined;
  const pointIndex =
    isDragging && mode === "point" ? drag.current?.index : (hover?.pointIndex ?? focusedPoint);
  const activePoint = mode === "point" && pointIndex !== undefined ? points[pointIndex] : undefined;
  const ghostPoint =
    mode === "point" && hover?.nearCurve
      ? { x: hover.x, y: clamp(evaluateCurve(points, hover.x)) }
      : undefined;
  const feedback = disabled
    ? undefined
    : regionKey
      ? `${curveRegionLabels[regionKey]}  ${curves.parametric[regionKey] > 0 ? "+" : ""}${curves.parametric[regionKey]}`
      : activePoint
        ? translateUi("输入 {{v1}} · 输出 {{v2}}", [activePoint.x, activePoint.y])
        : ghostPoint
          ? translateUi("输入 {{v1}} · 输出 {{v2}}", [ghostPoint.x, ghostPoint.y])
          : undefined;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={disabled}>
        <div className="relative grid grid-cols-[4px_minmax(0,1fr)] gap-1 rounded-lg bg-zinc-950 p-2">
          {feedback && (
            <div
              role="status"
              aria-live="off"
              aria-label={translateUi("曲线交互反馈")}
              className="pointer-events-none absolute inset-x-5 top-3 z-10 flex items-center justify-between gap-2 text-[10px] text-zinc-100 tabular-nums"
            >
              <span className="rounded bg-zinc-950/85 px-1.5 py-1 ring-1 ring-white/10 backdrop-blur-sm">
                {feedback}
              </span>
              <span className="flex items-center gap-1 rounded bg-zinc-950/85 px-1.5 py-1 text-zinc-300 ring-1 ring-white/10 backdrop-blur-sm">
                {regionKey && <MoveVertical aria-hidden="true" className="size-3" />}
                {ghostPoint
                  ? translateUi("单击加点")
                  : regionKey
                    ? translateUi("上下拖动")
                    : translateUi("拖动调节")}
              </span>
            </div>
          )}
          <div aria-hidden="true" className="my-2 rounded-sm bg-linear-to-t from-black to-white" />
          <svg
            viewBox="-8 -8 271 271"
            role="group"
            aria-label={
              mode === "point"
                ? translateUi("{{v1}}点曲线编辑器", [channel.toUpperCase()])
                : translateUi("参数曲线编辑器")
            }
            tabIndex={disabled ? -1 : 0}
            className="block aspect-square w-full touch-none overflow-visible outline-none select-none focus-visible:ring-1 focus-visible:ring-zinc-500"
            style={{
              cursor: disabled
                ? "default"
                : mode === "parametric" && hover
                  ? "ns-resize"
                  : isDragging || hover?.pointIndex !== undefined
                    ? "move"
                    : ghostPoint
                      ? "crosshair"
                      : "default",
            }}
            onPointerDown={(event) => {
              if (disabled || event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.focus();
              const p = position(event),
                next = resolveCurves(curves);
              if (p.x < 0 || p.x > 255 || p.y < 0 || p.y > 255) return;
              let index = 0;
              const radius = (11 * 271) / event.currentTarget.getBoundingClientRect().width;
              if (mode === "point") {
                index = hitPoint(p.x, p.y, radius);
                if (index < 0) {
                  const x = clamp(p.x);
                  if (
                    points.length >= 32 ||
                    x <= points[0].x ||
                    x >= points[points.length - 1].x ||
                    points.some((point) => point.x === x) ||
                    Math.abs(p.y - evaluateCurve(points, x)) > radius
                  )
                    return;
                  index = points.findIndex((point) => point.x > x);
                  next[channel].splice(index, 0, { x, y: clamp(evaluateCurve(points, x)) });
                  onPreview(next);
                }
                onSelected(index);
              } else index = [...curves.parametric.splits, 255].findIndex((x) => p.x <= x);
              setIsDragging(true);
              setHover({ x: clamp(p.x), pointIndex: mode === "point" ? index : undefined });
              if (mode === "parametric") setHoveredRegion(index);
              drag.current = {
                start: resolveCurves(curves),
                last: next,
                index,
                x: p.x,
                y: p.y,
                point: mode === "point" ? { ...next[channel][index] } : undefined,
                amount: mode === "parametric" ? curves.parametric[curveRegions[index]] : undefined,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const current = drag.current;
              if (!current) {
                showHover(
                  position(event),
                  (11 * 271) / event.currentTarget.getBoundingClientRect().width,
                );
                return;
              }
              const p = position(event),
                next = resolveCurves(current.last),
                fine = event.altKey ? 0.1 : 1;
              if (mode === "point" && current.point) {
                const list = next[channel],
                  i = current.index;
                list[i] = {
                  x: clamp(
                    current.point.x + (event.shiftKey ? 0 : (p.x - current.x) * fine),
                    i > 0 ? list[i - 1].x + 1 : 0,
                    i < list.length - 1 ? list[i + 1].x - 1 : 255,
                  ),
                  y: clamp(current.point.y + (p.y - current.y) * fine),
                };
                current.point = {
                  x: Math.max(
                    i > 0 ? list[i - 1].x + 1 : 0,
                    Math.min(
                      i < list.length - 1 ? list[i + 1].x - 1 : 255,
                      current.point.x + (event.shiftKey ? 0 : (p.x - current.x) * fine),
                    ),
                  ),
                  y: Math.max(0, Math.min(255, current.point.y + (p.y - current.y) * fine)),
                };
              } else {
                const key = curveRegions[current.index];
                current.amount = Math.max(
                  -100,
                  Math.min(100, (current.amount ?? 0) + (p.y - current.y) * fine),
                );
                next.parametric[key] = clamp(current.amount, -100, 100);
              }
              current.x = p.x;
              current.y = p.y;
              current.last = next;
              setHover({ x: clamp(p.x), pointIndex: mode === "point" ? current.index : undefined });
              onPreview(next);
            }}
            onPointerUp={(event) => {
              const index = drag.current?.index;
              end();
              showHover(
                position(event),
                (11 * 271) / event.currentTarget.getBoundingClientRect().width,
              );
              if (mode === "point" && index !== undefined)
                event.currentTarget
                  .querySelector<SVGElement>(`[data-curve-point="${index}"]`)
                  ?.focus();
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onPointerCancel={() => end(true)}
            onPointerLeave={() => {
              if (!drag.current) {
                setHoveredRegion(undefined);
                setHover(undefined);
              }
            }}
            onLostPointerCapture={() => end(true)}
            onDoubleClick={(event) => {
              if (mode !== "point" || disabled) return;
              // Pointer capture retargets click events to the SVG, so hit-test the
              // final coordinates instead of relying on the event's target node.
              const p = position(event);
              const radius = (11 * 271) / event.currentTarget.getBoundingClientRect().width;
              const index = hitPoint(p.x, p.y, radius);
              if (index >= 0) remove(index);
            }}
            onContextMenu={(event) => {
              end(true);
              const point = (event.target as Element).getAttribute("data-curve-point");
              const index = point === null ? undefined : Number(point);
              setContextPoint(index);
              if (index !== undefined) onSelected(index);
            }}
            onKeyDown={(event) => {
              if (
                drag.current &&
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === "z"
              ) {
                event.preventDefault();
                event.stopPropagation();
                end(true);
              }
              if (event.key === "Escape") {
                if (drag.current) {
                  event.preventDefault();
                  event.stopPropagation();
                }
                end(true);
              }
            }}
          >
            <rect width="255" height="255" fill="#18181b" />
            {mode === "parametric" && activeRegion !== undefined && activeRegion >= 0 && (
              <rect
                x={[0, ...curves.parametric.splits][activeRegion]}
                y="0"
                width={
                  [...curves.parametric.splits, 255][activeRegion] -
                  [0, ...curves.parametric.splits][activeRegion]
                }
                height="255"
                fill="white"
                opacity="0.06"
                pointerEvents="none"
              />
            )}
            {analysis && (
              <path
                d={analysis.paths[channel === "rgb" ? "luminance" : channel]}
                transform="scale(1 2.55)"
                fill={colors[channel]}
                opacity="0.17"
                pointerEvents="none"
              />
            )}
            {[0, 63.75, 127.5, 191.25, 255].map((n) => (
              <path
                key={n}
                d={`M${n},0V255 M0,${n}H255`}
                stroke="white"
                strokeOpacity="0.1"
                strokeWidth="0.75"
                pointerEvents="none"
              />
            ))}
            <path
              d="M0,255L255,0"
              stroke="white"
              strokeOpacity="0.22"
              strokeDasharray="3 3"
              pointerEvents="none"
            />
            {mode === "parametric" &&
              curves.parametric.splits.map((x) => (
                <path
                  key={x}
                  d={`M${x},0V255`}
                  stroke="#a1a1aa"
                  strokeOpacity="0.5"
                  strokeDasharray="2 4"
                  pointerEvents="none"
                />
              ))}
            <path
              d={curveGraphPath(points, mode === "parametric" ? curves.parametric : undefined)}
              fill="none"
              stroke={colors[channel]}
              strokeWidth="2"
              pointerEvents="none"
            />
            {ghostPoint && (
              <circle
                cx={ghostPoint.x}
                cy={255 - ghostPoint.y}
                r="4"
                fill="#18181b"
                stroke={colors[channel]}
                strokeWidth="1.5"
                strokeDasharray="2 2"
                pointerEvents="none"
              />
            )}
            {activePoint && feedback && (
              <circle
                cx={activePoint.x}
                cy={255 - activePoint.y}
                r="7"
                fill="none"
                stroke={colors[channel]}
                strokeOpacity="0.5"
                strokeWidth="1"
                pointerEvents="none"
              />
            )}
            {sampleInput !== undefined && (
              <g pointerEvents="none">
                <path
                  d={`M${sampleInput},0V255`}
                  stroke="#fbbf24"
                  strokeOpacity="0.55"
                  strokeDasharray="2 3"
                />
                <circle
                  cx={sampleInput}
                  cy={
                    255 -
                    (mode === "parametric"
                      ? evaluateParametric(curves.parametric, sampleInput)
                      : evaluateCurve(points, sampleInput))
                  }
                  r="4"
                  fill="none"
                  stroke="#fbbf24"
                />
              </g>
            )}
            {mode === "point" &&
              points.map((point, index) => (
                <circle
                  key={index}
                  data-curve-point={index}
                  cx={point.x}
                  cy={255 - point.y}
                  r={index === selected ? 4.5 : 3.5}
                  fill={index === selected ? "#fafafa" : "#27272a"}
                  stroke={colors[channel]}
                  strokeWidth="1.5"
                  role="slider"
                  tabIndex={disabled ? -1 : 0}
                  aria-disabled={disabled}
                  aria-label={translateUi("{{v1}}曲线控制点{{v2}}", [
                    channel.toUpperCase(),
                    index + 1,
                  ])}
                  aria-valuemin={0}
                  aria-valuemax={255}
                  aria-valuenow={point.y}
                  aria-valuetext={translateUi("输入 {{v1}}，输出 {{v2}}", [point.x, point.y])}
                  onFocus={(event) => {
                    onSelected(index);
                    if (event.currentTarget.matches(":focus-visible")) setFocusedPoint(index);
                  }}
                  onBlur={() => setFocusedPoint(undefined)}
                  onKeyDown={(event) => {
                    if (disabled) return;
                    if (["Delete", "Backspace"].includes(event.key)) {
                      event.preventDefault();
                      remove(index);
                      return;
                    }
                    if (
                      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(
                        event.key,
                      )
                    )
                      return;
                    event.preventDefault();
                    event.stopPropagation();
                    const next = resolveCurves(curves),
                      step = event.shiftKey ? 10 : 1;
                    const x = clamp(
                      point.x +
                        (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
                      index > 0 ? points[index - 1].x + 1 : 0,
                      index < points.length - 1 ? points[index + 1].x - 1 : 255,
                    );
                    const y = clamp(
                      event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? 255
                          : point.y +
                            (event.key === "ArrowUp"
                              ? step
                              : event.key === "ArrowDown"
                                ? -step
                                : 0),
                    );
                    next[channel][index] = { x, y };
                    onChange(next);
                  }}
                  className="cursor-move outline-none focus:stroke-white focus:stroke-3"
                />
              ))}
          </svg>
          <span />{" "}
          <div
            aria-hidden="true"
            className="mx-2 h-1 rounded-sm bg-linear-to-r from-black to-white"
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-40 rounded-lg text-xs">
        {mode === "point" && (
          <ContextMenuItem
            disabled={
              contextPoint === undefined || contextPoint <= 0 || contextPoint >= points.length - 1
            }
            onSelect={() => {
              if (contextPoint !== undefined) remove(contextPoint);
            }}
          >
            {translateUi("删除控制点")}
          </ContextMenuItem>
        )}
        <ContextMenuItem
          onSelect={() => {
            const next = resolveCurves(curves);
            if (mode === "point") next[channel] = linearCurve();
            else next.parametric = resolveCurves().parametric;
            onSelected(0);
            onChange(next);
          }}
        >
          {mode === "point" ? translateUi("重置当前通道") : translateUi("重置参数曲线")}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          onSelect={() => {
            onSelected(0);
            onChange(resolveCurves());
          }}
        >
          {translateUi("重置全部曲线")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
