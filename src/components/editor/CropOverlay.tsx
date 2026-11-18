import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  dragCrop,
  fitCropRotation,
  straightenAngle,
  type CropHandle,
  type CropSettings,
} from "@/features/editor/crop";
const handles = [
  ["nw", 0, 0, "左上"],
  ["n", 50, 0, "上"],
  ["ne", 100, 0, "右上"],
  ["w", 0, 50, "左"],
  ["e", 100, 50, "右"],
  ["sw", 0, 100, "左下"],
  ["s", 50, 100, "下"],
  ["se", 100, 100, "右下"],
] as const;
export function CropOverlay({
  value,
  grid,
  scale,
  onChange,
  panning = false,
  imageAspect = 1,
  straighten = false,
  onStraightenDone,
}: {
  value: CropSettings;
  grid: boolean;
  scale: number;
  onChange: (value: CropSettings) => void;
  panning?: boolean;
  imageAspect?: number;
  straighten?: boolean;
  onStraightenDone?: () => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<CropSettings>();
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    width: number;
    height: number;
    base: CropSettings;
    handle: CropHandle | "straighten";
    originX: number;
    originY: number;
    last: CropSettings;
  }>(undefined);
  const [line, setLine] = useState<{ x1: number; y1: number; x2: number; y2: number }>();
  const callback = useRef(onChange);
  callback.current = onChange;
  function cancel() {
    drag.current = undefined;
    setDraft(undefined);
    setLine(undefined);
  }
  useEffect(() => {
    cancel();
  }, [value]);
  useEffect(() => {
    window.addEventListener("blur", cancel);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && drag.current) {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    };
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", escape, true);
    };
  }, []);
  const shown = draft ?? value;
  function move(event: PointerEvent) {
    const edit = drag.current;
    if (!edit || edit.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (edit.handle === "straighten") {
      const from = {
        x: (edit.startX - edit.originX) / edit.width,
        y: (edit.startY - edit.originY) / edit.height,
      };
      const to = {
        x: Math.max(0, Math.min(1, (event.clientX - edit.originX) / edit.width)),
        y: Math.max(0, Math.min(1, (event.clientY - edit.originY) / edit.height)),
      };
      setLine({ x1: from.x, y1: from.y, x2: to.x, y2: to.y });
      if (Math.hypot(event.clientX - edit.startX, event.clientY - edit.startY) >= 6)
        edit.last = fitCropRotation(
          edit.base,
          edit.base.angle + straightenAngle(from, to, imageAspect),
          imageAspect,
        );
      return;
    }
    edit.last = dragCrop(
      edit.base,
      edit.handle,
      (event.clientX - edit.startX) / edit.width,
      (event.clientY - edit.startY) / edit.height,
      imageAspect,
    );
    setDraft(edit.last);
  }
  function end(event: PointerEvent) {
    const edit = drag.current;
    if (!edit || edit.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (event.type === "pointerup") {
      move(event);
      callback.current(edit.last);
      if (edit.handle === "straighten") onStraightenDone?.();
    }
    cancel();
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return (
    <div
      ref={surface}
      className="pointer-events-none absolute inset-0"
      style={{
        pointerEvents: straighten && !panning ? "auto" : undefined,
        cursor: straighten ? "crosshair" : undefined,
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        if (panning || event.button !== 0 || drag.current) return;
        const target = (event.target as Element).closest("[data-crop-handle]");
        const bounds = surface.current?.getBoundingClientRect();
        if ((!target && !straighten) || !bounds?.width || !bounds.height) return;
        event.preventDefault();
        event.stopPropagation();
        (target as HTMLElement | null)?.focus({ preventScroll: true });
        drag.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          width: bounds.width,
          height: bounds.height,
          base: value,
          last: value,
          handle: straighten
            ? "straighten"
            : (target!.getAttribute("data-crop-handle") as CropHandle),
          originX: bounds.left,
          originY: bounds.top,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute bg-black/55"
          style={{ inset: "0 0 auto", height: `${shown.y * 100}%` }}
        />
        <div
          className="absolute bg-black/55"
          style={{
            inset: `${(shown.y + shown.height) * 100}% 0 0`,
          }}
        />
        <div
          className="absolute bg-black/55"
          style={{
            left: 0,
            top: `${shown.y * 100}%`,
            width: `${shown.x * 100}%`,
            height: `${shown.height * 100}%`,
          }}
        />
        <div
          className="absolute bg-black/55"
          style={{
            right: 0,
            top: `${shown.y * 100}%`,
            left: `${(shown.x + shown.width) * 100}%`,
            height: `${shown.height * 100}%`,
          }}
        />
      </div>
      <div
        aria-label="裁剪选区"
        className="absolute border-white"
        style={{
          left: `${shown.x * 100}%`,
          top: `${shown.y * 100}%`,
          width: `${shown.width * 100}%`,
          height: `${shown.height * 100}%`,
          borderWidth: 1 / scale,
        }}
      >
        <button
          type="button"
          aria-label="移动裁剪选区"
          data-crop-handle="move"
          className="absolute inset-0 size-full cursor-move outline-none focus-visible:ring-2 focus-visible:ring-white"
          style={{ pointerEvents: panning || straighten ? "none" : "auto" }}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const bounds = surface.current!.getBoundingClientRect();
            const step = event.shiftKey ? 10 : 1;
            onChange(
              dragCrop(
                value,
                "move",
                (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0) /
                  bounds.width,
                (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0) /
                  bounds.height,
                imageAspect,
              ),
            );
          }}
        />
        {grid && (
          <svg
            aria-label="三分线"
            className="pointer-events-none absolute inset-0 size-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <path
              d="M 33.333 0 V 100 M 66.667 0 V 100 M 0 33.333 H 100 M 0 66.667 H 100"
              fill="none"
              stroke="black"
              strokeOpacity=".4"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M 33.333 0 V 100 M 66.667 0 V 100 M 0 33.333 H 100 M 0 66.667 H 100"
              fill="none"
              stroke="white"
              strokeOpacity=".8"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {handles.map(([handle, x, y, label]) => (
          <button
            key={handle}
            type="button"
            aria-label={`调整裁剪${label}边界`}
            data-crop-handle={handle}
            className="absolute -translate-1/2 rounded-xs border border-black/60 bg-white outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            style={{
              left: `${x}%`,
              top: `${y}%`,
              width: 10 / scale,
              height: 10 / scale,
              borderWidth: 1 / scale,
              cursor: `${handle === "n" || handle === "s" ? "ns" : handle === "w" || handle === "e" ? "ew" : handle === "ne" || handle === "sw" ? "nesw" : "nwse"}-resize`,
              pointerEvents: panning || straighten ? "none" : "auto",
            }}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              const bounds = surface.current!.getBoundingClientRect(),
                step = event.shiftKey ? 10 : 1;
              onChange(
                dragCrop(
                  value,
                  handle,
                  (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0) /
                    bounds.width,
                  (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0) /
                    bounds.height,
                  imageAspect,
                ),
              );
            }}
          />
        ))}
      </div>
      {line && (
        <svg
          aria-label="拉直参考线"
          className="pointer-events-none absolute inset-0 size-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <line
            x1={line.x1 * 100}
            y1={line.y1 * 100}
            x2={line.x2 * 100}
            y2={line.y2 * 100}
            stroke="white"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </div>
  );
}
