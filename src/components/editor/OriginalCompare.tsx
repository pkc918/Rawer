import { useUiText } from "@/i18n/uiText";
import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { ChevronsLeftRight } from "lucide-react";
import { PreviewImage } from "@/components/editor/PreviewImage";
import type { CropSettings } from "@/features/editor/crop";
import { useRawPreview } from "@/features/editor/use-raw-preview";
import type { ProjectPhoto } from "@/features/projects/types";

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function OriginalCompare({
  photo,
  size,
  sourceSize,
  crop,
  angle,
  geometryTransform,
  scale,
  position,
  onPositionChange,
  surface,
}: {
  photo: ProjectPhoto;
  size: { width: number; height: number };
  sourceSize: { width: number; height: number };
  crop: CropSettings;
  angle: number;
  geometryTransform?: string;
  scale: number;
  position: number;
  onPositionChange: (position: number) => void;
  surface: RefObject<HTMLDivElement | null>;
}) {
  const translateUi = useUiText();
  const raw = useRawPreview(photo, true);
  const originalFrame = raw.enabled ? raw.frame : undefined;
  const originalSource = raw.enabled ? undefined : photo.previewUrl;
  const pointerId = useRef<number | undefined>(undefined);
  const inverseScale = 1 / Math.max(scale, 0.01);

  function setPosition(clientX: number) {
    const bounds = surface.current?.getBoundingClientRect();
    if (!bounds?.width) return;
    onPositionChange(clamp((clientX - bounds.left) / bounds.width));
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setPosition(event.clientX);
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (pointerId.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    setPosition(event.clientX);
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (pointerId.current !== event.pointerId) return;
    event.stopPropagation();
    pointerId.current = undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 0.1 : 0.02;
    let next: number | undefined;
    if (event.key === "ArrowLeft") next = position - step;
    else if (event.key === "ArrowRight") next = position + step;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 1;
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onPositionChange(clamp(next));
  }

  if (!originalFrame && !originalSource) return null;

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${(1 - position) * 100}% 0 0)` }}
      >
        <div
          className="absolute overflow-hidden"
          style={{
            width: size.width,
            height: size.height,
            left: -crop.x * size.width,
            top: -crop.y * size.height,
            transform: `rotate(${angle}deg)`,
            transformOrigin: "center",
          }}
        >
          <PreviewImage
            direct={Boolean(originalFrame)}
            frame={originalFrame}
            src={originalSource}
            alt=""
            draggable={false}
            className="pointer-events-none block size-full max-w-none"
            style={{
              width: sourceSize.width,
              height: sourceSize.height,
              imageRendering: scale >= 1 ? "pixelated" : "auto",
              transform: geometryTransform,
              transformOrigin: "top left",
            }}
          />
        </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-20 font-medium tracking-[0.08em] text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.9)] transition-opacity"
        style={{
          left: 12 * inverseScale,
          top: 12 * inverseScale,
          fontSize: 11 * inverseScale,
          lineHeight: 1,
          opacity: position > 0.08 ? 1 : 0,
        }}
      >
        {translateUi("原图")}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-20 font-medium tracking-[0.08em] text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.9)] transition-opacity"
        style={{
          right: 12 * inverseScale,
          top: 12 * inverseScale,
          fontSize: 11 * inverseScale,
          lineHeight: 1,
          opacity: position < 0.92 ? 1 : 0,
        }}
      >
        {translateUi("当前")}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={translateUi("原图对比位置")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position * 100)}
        aria-valuetext={translateUi("{{v1}}% 原图", [Math.round(position * 100)])}
        title={translateUi("拖动查看原图")}
        className="group absolute inset-y-0 z-30 -translate-x-1/2 cursor-ew-resize touch-none outline-none"
        style={{ left: `${position * 100}%`, width: 36 * inverseScale }}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerEnd}
        onPointerCancel={pointerEnd}
        onLostPointerCapture={pointerEnd}
        onKeyDown={keyDown}
        onDoubleClick={(event) => {
          event.stopPropagation();
          onPositionChange(0.5);
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.35),0_0_10px_rgb(0_0_0/0.45)]"
          style={{ width: Math.max(1, inverseScale) }}
        />
        <div
          aria-hidden="true"
          className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-zinc-900 shadow-[0_1px_8px_rgb(0_0_0/0.35)] ring-1 ring-black/10 transition-[scale,box-shadow] group-hover:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-foreground/70"
          style={{ width: 32 * inverseScale, height: 32 * inverseScale }}
        >
          <ChevronsLeftRight
            aria-hidden="true"
            style={{ width: 16 * inverseScale, height: 16 * inverseScale }}
            strokeWidth={Math.max(1.5, scale * 2)}
          />
        </div>
      </div>
    </>
  );
}
