import { useUiText } from "@/i18n/uiText";
import { useRef, useState, type PointerEvent } from "react";
import type { Point } from "@/features/editor/canvas-viewport";
import type { GeometryGuide } from "@/features/editor/geometry";

export function GeometryGuides({
  guides,
  scale,
  toSource,
  toCanvas,
  onAdd,
}: {
  guides: GeometryGuide[];
  scale: number;
  toSource: (point: Point) => Point;
  toCanvas: (point: Point) => Point;
  onAdd: (guide: GeometryGuide) => void;
}) {
  const translateUi = useUiText();
  const drag = useRef<{ id: number; start: Point; source: Point }>(undefined);
  const [draft, setDraft] = useState<GeometryGuide>();
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    };
  };
  const inside = ({ x, y }: Point) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
  const finish = (event: PointerEvent<SVGSVGElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = undefined;
    setDraft(undefined);
    if (event.type !== "pointerup") return;
    const end = toSource(point(event));
    if (inside(end)) onAdd({ start: current.source, end });
  };

  return (
    <svg
      aria-label={translateUi("引导式透视参考线")}
      className="absolute inset-0 z-10 size-full touch-none text-zinc-300 dark:text-zinc-400"
      style={{ cursor: guides.length < 4 ? "crosshair" : "default" }}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current || guides.length >= 4) return;
        event.stopPropagation();
        const start = point(event);
        const source = toSource(start);
        if (!inside(source)) return;
        drag.current = { id: event.pointerId, start, source };
        event.currentTarget.setPointerCapture(event.pointerId);
        setDraft({ start, end: start });
      }}
      onPointerMove={(event) => {
        if (drag.current?.id !== event.pointerId) return;
        event.stopPropagation();
        setDraft({ start: drag.current.start, end: point(event) });
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {[
        ...guides.map(({ start, end }) => ({ start: toCanvas(start), end: toCanvas(end) })),
        ...(draft ? [draft] : []),
      ].map(({ start, end }, index) =>
        [start.x, start.y, end.x, end.y].every(Number.isFinite) ? (
          <line
            key={index}
            x1={`${start.x * 100}%`}
            y1={`${start.y * 100}%`}
            x2={`${end.x * 100}%`}
            y2={`${end.y * 100}%`}
            stroke="currentColor"
            strokeWidth={1.8 / scale}
            vectorEffect="non-scaling-stroke"
            style={{ filter: `drop-shadow(0 0 ${1 / scale}px black)` }}
          />
        ) : null,
      )}
    </svg>
  );
}
