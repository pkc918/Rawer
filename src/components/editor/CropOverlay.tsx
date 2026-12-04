import { useUiText } from "@/i18n/uiText";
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
  constrain,
  guiding = false,
  panning = false,
  imageAspect = 1,
  straighten = false,
  onStraightenDone,
}: {
  value: CropSettings;
  grid: boolean;
  scale: number;
  onChange: (value: CropSettings) => void;
  constrain?: (value: CropSettings) => CropSettings;
  guiding?: boolean;
  panning?: boolean;
  imageAspect?: number;
  straighten?: boolean;
  onStraightenDone?: () => void;
}) {
  const translateUi = useUiText();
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
  }, [value.x, value.y, value.width, value.height, value.angle, value.aspect, value.locked]);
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
  const constrained = (crop: CropSettings) => constrain?.(crop) ?? crop;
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
    setDraft(constrained(edit.last));
  }
  function end(event: PointerEvent) {
    const edit = drag.current;
    if (!edit || edit.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (event.type === "pointerup") {
      move(event);
      callback.current(constrained(edit.last));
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
        if (guiding || panning || event.button !== 0 || drag.current) return;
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
          className="absolute bg-black/45"
          style={{ inset: "0 0 auto", height: `${shown.y * 100}%` }}
        />
        <div
          className="absolute bg-black/45"
          style={{
            inset: `${(shown.y + shown.height) * 100}% 0 0`,
          }}
        />
        <div
          className="absolute bg-black/45"
          style={{
            left: 0,
            top: `${shown.y * 100}%`,
            width: `${shown.x * 100}%`,
            height: `${shown.height * 100}%`,
          }}
        />
        <div
          className="absolute bg-black/45"
          style={{
            right: 0,
            top: `${shown.y * 100}%`,
            left: `${(shown.x + shown.width) * 100}%`,
            height: `${shown.height * 100}%`,
          }}
        />
      </div>
      <div
        aria-label={translateUi("裁剪选区")}
        className="absolute"
        style={{
          left: `${shown.x * 100}%`,
          top: `${shown.y * 100}%`,
          width: `${shown.width * 100}%`,
          height: `${shown.height * 100}%`,
          borderRadius: 2 / scale,
          boxShadow: `inset 0 0 0 ${1 / scale}px rgb(255 255 255 / 0.25)`,
        }}
      >
        <button
          type="button"
          aria-label={translateUi("移动裁剪选区")}
          data-crop-handle="move"
          className="absolute inset-0 size-full cursor-move outline-none focus-visible:ring-2 focus-visible:ring-white"
          style={{ pointerEvents: panning || guiding || straighten ? "none" : "auto" }}
          tabIndex={guiding || straighten ? -1 : undefined}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const bounds = surface.current!.getBoundingClientRect();
            const step = event.shiftKey ? 10 : 1;
            onChange(
              constrained(
                dragCrop(
                  value,
                  "move",
                  (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0) /
                    bounds.width,
                  (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0) /
                    bounds.height,
                  imageAspect,
                ),
              ),
            );
          }}
        />
        {grid && (
          <svg
            aria-label={translateUi("三分线")}
            className="pointer-events-none absolute inset-0 size-full overflow-visible text-zinc-300"
            strokeLinecap="round"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <path
              d="M 33.333 0 V 100 M 66.667 0 V 100 M 0 33.333 H 100 M 0 66.667 H 100"
              fill="none"
              stroke="black"
              strokeOpacity=".65"
              strokeWidth={2.6 / scale}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M 33.333 0 V 100 M 66.667 0 V 100 M 0 33.333 H 100 M 0 66.667 H 100"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.2 / scale}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {handles.map(([handle, x, y, label]) => (
          <button
            key={handle}
            type="button"
            aria-label={translateUi("调整裁剪{{v1}}边界", [translateUi(label)])}
            data-crop-handle={handle}
            className="absolute -translate-1/2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-white"
            tabIndex={guiding || straighten ? -1 : undefined}
            style={{
              left: `${x}%`,
              top: `${y}%`,
              width: 28 / scale,
              height: 28 / scale,
              cursor: `${handle === "n" || handle === "s" ? "ns" : handle === "w" || handle === "e" ? "ew" : handle === "ne" || handle === "sw" ? "nesw" : "nwse"}-resize`,
              pointerEvents: panning || guiding || straighten ? "none" : "auto",
            }}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              const bounds = surface.current!.getBoundingClientRect(),
                step = event.shiftKey ? 10 : 1;
              onChange(
                constrained(
                  dragCrop(
                    value,
                    handle,
                    (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0) /
                      bounds.width,
                    (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0) /
                      bounds.height,
                    imageAspect,
                  ),
                ),
              );
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute border-zinc-500 dark:border-zinc-300 drop-shadow-[0_1px_1px_#000]"
              style={{
                left: `calc(50% + ${x === 0 ? -4 / scale : x === 100 ? 4 / scale : 0}px)`,
                top: `calc(50% + ${y === 0 ? -4 / scale : y === 100 ? 4 / scale : 0}px)`,
                width: (x === 50 ? 22 : 11) / scale,
                height: (y === 50 ? 22 : 11) / scale,
                borderRadius: 4 / scale,
                translate: `${x === 0 ? "0" : x === 100 ? "-100%" : "-50%"} ${y === 0 ? "0" : y === 100 ? "-100%" : "-50%"}`,
                borderLeftWidth: x === 0 ? 2 / scale : 0,
                borderRightWidth: x === 100 ? 2 / scale : 0,
                borderTopWidth: y === 0 ? 2 / scale : 0,
                borderBottomWidth: y === 100 ? 2 / scale : 0,
              }}
            />
          </button>
        ))}
      </div>
      {line && (
        <svg
          aria-label={translateUi("拉直参考线")}
          className="pointer-events-none absolute inset-0 size-full text-zinc-300"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <line
            x1={line.x1 * 100}
            y1={line.y1 * 100}
            x2={line.x2 * 100}
            y2={line.y2 * 100}
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth={1.8 / scale}
            vectorEffect="non-scaling-stroke"
            style={{ filter: `drop-shadow(0 0 ${1 / scale}px black)` }}
          />
        </svg>
      )}
    </div>
  );
}
