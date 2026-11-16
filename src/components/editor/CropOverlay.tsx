import { useEffect, useRef, useState, type PointerEvent } from "react";
import { dragCrop, type CropHandle, type CropSettings } from "@/features/editor/crop";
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
}: {
  value: CropSettings;
  grid: boolean;
  scale: number;
  onChange: (value: CropSettings) => void;
  panning?: boolean;
  imageAspect?: number;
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
    handle: CropHandle;
    last: CropSettings;
  }>(undefined);
  const callback = useRef(onChange);
  callback.current = onChange;
  function cancel() {
    drag.current = undefined;
    setDraft(undefined);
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
    }
    cancel();
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return (
    <div
      ref={surface}
      className="pointer-events-none absolute inset-0"
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        if (panning || event.button !== 0 || drag.current) return;
        const target = (event.target as Element).closest("[data-crop-handle]");
        const bounds = surface.current?.getBoundingClientRect();
        if (!target || !bounds?.width || !bounds.height) return;
        event.preventDefault();
        event.stopPropagation();
        (target as HTMLElement).focus({ preventScroll: true });
        drag.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          width: bounds.width,
          height: bounds.height,
          base: value,
          last: value,
          handle: target.getAttribute("data-crop-handle") as CropHandle,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
    >
      <div
        aria-label="裁剪选区"
        className="absolute border-white"
        style={{
          left: `${shown.x * 100}%`,
          top: `${shown.y * 100}%`,
          width: `${shown.width * 100}%`,
          height: `${shown.height * 100}%`,
          borderWidth: 1 / scale,
          boxShadow: "0 0 0 100vmax rgb(0 0 0 / .55)",
        }}
      >
        <button
          type="button"
          aria-label="移动裁剪选区"
          data-crop-handle="move"
          className="absolute inset-0 size-full cursor-move outline-none focus-visible:ring-2 focus-visible:ring-white"
          style={{ pointerEvents: panning ? "none" : "auto" }}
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
              stroke="white"
              strokeOpacity=".65"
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
              pointerEvents: panning ? "none" : "auto",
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
                ),
              );
            }}
          />
        ))}
      </div>
    </div>
  );
}
