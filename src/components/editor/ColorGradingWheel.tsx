import { useUiText } from "@/i18n/uiText";
import { useEffect, useRef, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import type { ColorGrade } from "@/features/editor/color-grading";

const hueCircle = "conic-gradient(from 90deg, #f44, #ff4, #4f4, #4ff, #44f, #f4f, #f44)";
const wrap = (h: number) => ((h % 360) + 360) % 360;
const clamp = (s: number) => Math.max(0, Math.min(100, s));

type Gesture = {
  pointerId: number;
  base: ColorGrade;
  last: ColorGrade;
  hueOnly: boolean;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  previousX: number;
  previousY: number;
};

export function ColorGradingWheel({
  value,
  label,
  compact = false,
  disabled = false,
  onPreview,
  onCommit,
  onCancel,
}: {
  value: ColorGrade;
  label: string;
  compact?: boolean;
  disabled?: boolean;
  onPreview: (grade: ColorGrade) => void;
  onCommit: (grade: ColorGrade) => void;
  onCancel: () => void;
}) {
  const translateUi = useUiText();
  const drag = useRef<Gesture | undefined>(undefined);
  const callbacks = useRef({ onPreview, onCommit, onCancel });
  callbacks.current = { onPreview, onCommit, onCancel };
  const cancel = () => {
    if (!drag.current) return;
    drag.current = undefined;
    callbacks.current.onCancel();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        drag.current &&
        (event.key === "Escape" ||
          ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z"))
      ) {
        event.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", cancel);
    };
  }, []);
  const position = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left - bounds.width / 2) / (bounds.width * 0.4),
      y: (event.clientY - bounds.top - bounds.height / 2) / (bounds.width * 0.4),
    };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const point = position(event);
    const fine = event.altKey ? 0.1 : 1;
    gesture.x += (point.x - gesture.previousX) * fine;
    gesture.y += (point.y - gesture.previousY) * fine;
    gesture.previousX = point.x;
    gesture.previousY = point.y;
    const x = gesture.x - gesture.offsetX,
      y = gesture.y - gesture.offsetY;
    const saturation = clamp(Math.hypot(x, y) * 100);
    const hue = saturation < 0.5 ? gesture.last.hue : wrap((Math.atan2(y, x) * 180) / Math.PI);
    gesture.last = {
      ...gesture.base,
      hue: Math.round(event.shiftKey && !gesture.hueOnly ? gesture.base.hue : hue) % 360,
      saturation: Math.round(
        gesture.hueOnly || event.metaKey || event.ctrlKey ? gesture.base.saturation : saturation,
      ),
    };
    callbacks.current.onPreview(gesture.last);
  };
  const angle = (value.hue * Math.PI) / 180;
  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={translateUi("{{v1}}颜色轮", [label])}
      aria-disabled={disabled}
      aria-description={translateUi(
        "左右调色相，上下调饱和度。拖动时 Shift 锁定色相，Command 或 Control 锁定饱和度，Option 或 Alt 精细调整，Esc 取消。",
      )}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value.saturation}
      aria-valuetext={translateUi("色相 {{v1}} 度，饱和度 {{v2}}%", [value.hue, value.saturation])}
      className={cn(
        "relative mx-auto aspect-square w-full max-w-46 touch-none rounded-full outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background",
        compact && "max-w-23",
        disabled && "opacity-40",
      )}
      style={{ background: hueCircle }}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        const { x, y } = position(event);
        const hueOnly = Math.hypot(x, y) > 1.1;
        const radius = hueOnly ? 1.175 : value.saturation / 100;
        const markerX = Math.cos(angle) * radius;
        const markerY = Math.sin(angle) * radius;
        const hit = event.altKey || Math.hypot(x - markerX, y - markerY) < (compact ? 0.3 : 0.16);
        drag.current = {
          pointerId: event.pointerId,
          base: { ...value },
          last: { ...value },
          hueOnly,
          x,
          y,
          previousX: x,
          previousY: y,
          offsetX: hit ? x - markerX : 0,
          offsetY: hit ? y - markerY : 0,
        };
        move(event);
      }}
      onPointerMove={move}
      onPointerUp={(event) => {
        if (!drag.current || event.pointerId !== drag.current.pointerId) return;
        move(event);
        const last = drag.current.last;
        drag.current = undefined;
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
        callbacks.current.onCommit(last);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onDoubleClick={() => !disabled && onCommit({ ...value, saturation: 0 })}
      onKeyDown={(event) => {
        if (disabled || drag.current) return;
        const step = event.shiftKey ? 10 : 1;
        const next = { ...value };
        if (event.key === "ArrowLeft") next.hue = wrap(value.hue - step);
        else if (event.key === "ArrowRight") next.hue = wrap(value.hue + step);
        else if (event.key === "ArrowUp") next.saturation = clamp(value.saturation + step);
        else if (event.key === "ArrowDown") next.saturation = clamp(value.saturation - step);
        else if (event.key === "Home") next.saturation = 0;
        else if (event.key === "End") next.saturation = 100;
        else return;
        event.preventDefault();
        onCommit(next);
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[6%] rounded-full border-[3px] border-background/90"
        style={{
          background: `radial-gradient(circle, #e4e4e7 0%, rgb(228 228 231 / 0) 72%), ${hueCircle}`,
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[10%] rounded-full border border-white/15"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 size-1 -translate-1/2 rounded-full bg-black/25"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute size-2.5 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]"
        style={{
          left: `${50 + Math.cos(angle) * 47}%`,
          top: `${50 + Math.sin(angle) * 47}%`,
          background: `hsl(${value.hue} 100% 50%)`,
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]"
        style={{
          left: `${50 + Math.cos(angle) * value.saturation * 0.4}%`,
          top: `${50 + Math.sin(angle) * value.saturation * 0.4}%`,
          background: `hsl(${value.hue} ${value.saturation}% 60%)`,
        }}
      />
    </div>
  );
}
