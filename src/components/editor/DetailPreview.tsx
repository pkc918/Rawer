import { uiMessage, useUiText } from "@/i18n/uiText";
import { MaskPreview } from "@/features/editor/mask-renderer";
import { activeRetouch } from "@/features/editor/retouch";
import { hasActiveLensBlur, lensBlurSamplingHalo } from "@/features/editor/lens-blur";
import { hasOpticsGeometry, opticsSamplingHalo } from "@/features/editor/optics";
import {
  clampDetailPoint,
  type DetailView,
  type DetailViewport,
} from "@/features/editor/detail-inspector";
import type { Point, Size } from "@/features/editor/canvas-viewport";
import { resolveDetails } from "@/features/editor/details";
import { decodeDetailRegion, type DetailRegionPixels } from "@/features/editor/detail-region";
import {
  DetailRegionSession,
  detailRegionCovers,
  detailTileSize,
} from "@/features/editor/detail-region-session";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { RawPreviewRenderer, type RawPreviewFrame } from "@/features/editor/raw-preview-renderer";
import { rawEngine, nativeRawPhoto, type RawPreviewInfo } from "@/features/editor/raw-engine";
import { systemRawKey } from "@/features/editor/system-raw-session";
import type { ProjectPhoto } from "@/features/projects/types";
import { drawBitmapAdjustments } from "@/features/editor/bitmap-adjustments";
import { disposeBitmapEffects } from "@/features/editor/bitmap-effects-renderer";
import shader from "../../../src-tauri/crates/rawer-engine/src/preview.frag?raw";

type Region = Omit<DetailRegionPixels, "pixels"> & {
  pixels?: Float32Array;
  bitmap?: HTMLCanvasElement;
};
export function DetailPreview({
  active,
  photo,
  previewFrame,
  info,
  mask,
  point,
  zoom,
  targetSize,
  animating,
  before,
  view,
  onPointChange,
  onViewportChange,
}: {
  active: boolean;
  photo: ProjectPhoto;
  previewFrame?: RawPreviewFrame;
  info?: RawPreviewInfo;
  mask: boolean;
  point: Point;
  zoom: number;
  targetSize: Size;
  animating: boolean;
  before: boolean;
  view: DetailView;
  onPointChange: (point: Point) => void;
  onViewportChange: (viewport: DetailViewport) => void;
}) {
  const translateUi = useUiText();
  const [viewportSize, setViewportSize] = useState({ width: 240, height: 160 });
  const motionSize = useRef(viewportSize);
  const motion = useRef(animating);
  const enabled = useRef(active);
  enabled.current = active;
  motion.current = animating;
  // Draw the larger viewport once and reveal/crop it during the transition.
  // Do not resize the pixel buffer or rerender React on every animation frame.
  motionSize.current = animating
    ? {
        width: Math.max(motionSize.current.width, viewportSize.width, targetSize.width),
        height: Math.max(motionSize.current.height, viewportSize.height, targetSize.height),
      }
    : viewportSize;
  const size = motionSize.current;
  const [bitmap, setBitmap] = useState<HTMLImageElement>();
  const [region, setRegion] = useState<Region>();
  const [error, setError] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bitmapMasks = useRef<MaskPreview | undefined>(undefined);
  const bitmapOutput = useRef<HTMLCanvasElement | null>(null);
  const renderer = useRef<RawPreviewRenderer | undefined>(undefined);
  const uploaded = useRef<Region | undefined>(undefined);
  const session = useRef<DetailRegionSession | undefined>(undefined);
  const processed = useRef<
    | {
        region: Region;
        values: unknown;
        aberration?: [number, number];
        mask: boolean;
        before: boolean;
        view: DetailView;
        source: HTMLCanvasElement;
      }
    | undefined
  >(undefined);
  const [showUpdating, setShowUpdating] = useState(false);
  const drag = useRef<
    { pointerId: number; x: number; y: number; point: Point; original: Point } | undefined
  >(undefined);
  const raw = nativeRawPhoto(photo);
  const primaryKey = info?.systemRendered ? systemRawKey(photo.adjustments) : "";
  const fullWidth = raw ? info?.width : bitmap?.naturalWidth;
  const fullHeight = raw ? info?.height : bitmap?.naturalHeight;
  const margin =
    opticsSamplingHalo(
      photo.adjustments?.optics,
      fullWidth ?? 0,
      fullHeight ?? 0,
      previewFrame?.aberration,
    ) +
    lensBlurSamplingHalo(photo.adjustments?.lensBlur, fullWidth ?? 0, fullHeight ?? 0) +
    8 +
    (photo.adjustments?.clarity && fullWidth && fullHeight
      ? Math.round(Math.min(fullWidth, fullHeight) * 0.02)
      : photo.adjustments?.texture && fullWidth && fullHeight
        ? Math.round(Math.min(fullWidth, fullHeight) * 0.002)
        : 0);
  const request = { point, width: size.width / zoom, height: size.height / zoom, halo: margin };
  const readWidth = Math.max(size.width, targetSize.width) / zoom,
    readHeight = Math.max(size.height, targetSize.height) / zoom;
  // Repair strokes may sample pixels outside the detail tile.
  const samplingFallback = Boolean(
    (!before &&
      !mask &&
      previewFrame &&
      (activeRetouch(photo.adjustments?.retouch).length ||
        activeRetouch(photo.adjustments?.blemishes).length)) ||
    ((hasOpticsGeometry(photo.adjustments?.optics) ||
      hasActiveLensBlur(photo.adjustments?.lensBlur)) &&
      ((readWidth + 2 * margin > 1024 && (fullWidth ?? 0) > 1024) ||
        (readHeight + 2 * margin > 1024 && (fullHeight ?? 0) > 1024))),
  );
  const covered = Boolean(!samplingFallback && region && detailRegionCovers(region, request));
  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (enabled.current && !motion.current)
        setViewportSize({
          width: Math.max(1, Math.floor(entry.contentRect.width)),
          height: Math.max(1, Math.floor(entry.contentRect.height)),
        });
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!active || animating || !viewport.current) return;
    const next = {
      width: Math.max(1, viewport.current.clientWidth),
      height: Math.max(1, viewport.current.clientHeight),
    };
    setViewportSize((current) =>
      current.width === next.width && current.height === next.height ? current : next,
    );
  }, [active, animating, targetSize.width, targetSize.height]);
  useEffect(() => {
    if (!photo.previewUrl) return;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!cancelled) setBitmap(image);
    };
    image.onerror = () => {
      if (!cancelled && !raw) setError("无法读取原图，请重新打开照片");
    };
    image.src = photo.previewUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [raw, photo.previewUrl, samplingFallback]);
  useEffect(() => {
    if (!raw || !photo.assetId) return;
    const assetId = photo.assetId;
    const current = new DetailRegionSession(
      async (next) =>
        decodeDetailRegion(
          await rawEngine.detailPixels(
            assetId,
            next.point.x,
            next.point.y,
            detailTileSize(next.width, next.halo),
            detailTileSize(next.height, next.halo),
            photo.adjustments,
          ),
        ),
      (next) => {
        setRegion(next);
        setError("");
      },
      (e) => setError(String(e)),
    );
    session.current = current;
    setRegion(undefined);
    return () => {
      current.dispose();
      session.current = undefined;
    };
  }, [raw, photo.assetId, primaryKey]);
  useEffect(() => {
    if (!active || !raw || !fullWidth || !fullHeight || samplingFallback) return;
    // Prefetch the final viewport once, rather than requesting every transition frame.
    const frame = requestAnimationFrame(() =>
      session.current?.request({ point, width: readWidth, height: readHeight, halo: margin }),
    );
    return () => cancelAnimationFrame(frame);
  }, [
    active,
    raw,
    fullWidth,
    fullHeight,
    point.x,
    point.y,
    readWidth,
    readHeight,
    margin,
    samplingFallback,
    primaryKey,
  ]);
  useLayoutEffect(() => {
    if (!active || raw || !bitmap || covered || samplingFallback) return;
    const width = Math.min(bitmap.naturalWidth, detailTileSize(request.width, margin)),
      height = Math.min(bitmap.naturalHeight, detailTileSize(request.height, margin));
    const origin: [number, number] = [
      Math.max(
        0,
        Math.min(
          bitmap.naturalWidth - width,
          Math.round(point.x * bitmap.naturalWidth - width / 2),
        ),
      ),
      Math.max(
        0,
        Math.min(
          bitmap.naturalHeight - height,
          Math.round(point.y * bitmap.naturalHeight - height / 2),
        ),
      ),
    ];
    const tile = document.createElement("canvas");
    tile.width = width;
    tile.height = height;
    tile
      .getContext("2d")!
      .drawImage(bitmap, origin[0], origin[1], width, height, 0, 0, width, height);
    setRegion({
      width,
      height,
      origin,
      full: [bitmap.naturalWidth, bitmap.naturalHeight],
      bitmap: tile,
    });
  }, [
    active,
    raw,
    bitmap,
    covered,
    point.x,
    point.y,
    size.width,
    size.height,
    zoom,
    margin,
    samplingFallback,
  ]);
  useEffect(
    () => () => {
      renderer.current?.dispose();
      renderer.current = undefined;
      uploaded.current = undefined;
      processed.current = undefined;
      if (bitmapOutput.current) disposeBitmapEffects(bitmapOutput.current);
      bitmapMasks.current?.dispose();
      bitmapMasks.current = undefined;
    },
    [],
  );
  useEffect(
    () => () => {
      if (region?.bitmap) disposeBitmapEffects(region.bitmap);
    },
    [region],
  );
  useEffect(() => {
    if (!active || covered || error || samplingFallback) {
      setShowUpdating(false);
      return;
    }
    const timer = setTimeout(() => setShowUpdating(true), 300);
    return () => clearTimeout(timer);
  }, [active, covered, error, samplingFallback]);
  useLayoutEffect(() => {
    if (!active || !canvas.current || !fullWidth || !fullHeight) return;
    try {
      const target = canvas.current;
      const w = Math.min(fullWidth, size.width / zoom),
        h = Math.min(fullHeight, size.height / zoom);
      const left = Math.max(0, Math.min(fullWidth - w, point.x * fullWidth - w / 2));
      const top = Math.max(0, Math.min(fullHeight - h, point.y * fullHeight - h / 2));
      let source: CanvasImageSource | undefined,
        x = left,
        y = top,
        sw = w,
        sh = h;
      if (covered && region) {
        let cached = processed.current;
        if (
          !cached ||
          cached.region !== region ||
          cached.values !== photo.adjustments ||
          cached.aberration?.[0] !== previewFrame?.aberration?.[0] ||
          cached.aberration?.[1] !== previewFrame?.aberration?.[1] ||
          cached.mask !== mask ||
          cached.before !== before ||
          cached.view !== view
        ) {
          const values = before
            ? {
                ...photo.adjustments!,
                details: {
                  ...resolveDetails(photo.adjustments?.details),
                  [view === "sharpen" ? "sharpeningEnabled" : "noiseEnabled"]: false,
                },
              }
            : photo.adjustments;
          const options = {
            origin: region.origin,
            fullSize: region.full,
            mask: mask && !before,
            aberration: previewFrame?.aberration,
          };
          let output: HTMLCanvasElement;
          if (region.pixels) {
            if (!renderer.current?.available) {
              renderer.current = new RawPreviewRenderer(
                { ...region, pixels: region.pixels },
                shader,
                info?.whiteBalance,
                info?.systemRendered,
                info?.cameraLook,
              );
              uploaded.current = region;
            } else if (uploaded.current !== region) {
              renderer.current.uploadPixels({ ...region, pixels: region.pixels });
              uploaded.current = region;
            }
            output = renderer.current.render(values, options).canvas;
          } else {
            output = bitmapOutput.current ??= document.createElement("canvas");
            if (output.width !== region.width) output.width = region.width;
            if (output.height !== region.height) output.height = region.height;
            drawBitmapAdjustments(output.getContext("2d")!, region.bitmap!, values, {
              gpuEffects: true,
              detail: options,
            });
            if (!options.mask && values?.masks?.items.length) {
              bitmapMasks.current ??= new MaskPreview();
              bitmapMasks.current.invalidate();
              output = bitmapMasks.current.render(output, values.masks, options);
            }
          }
          // Read back a developed tile once. Panning/resizing must not repeatedly
          // transfer the same WebGL canvas into the visible 2D canvas each frame.
          const snapshot = processed.current?.source ?? document.createElement("canvas");
          if (snapshot.width !== output.width) snapshot.width = output.width;
          if (snapshot.height !== output.height) snapshot.height = output.height;
          const snapshotContext = snapshot.getContext("2d", { willReadFrequently: true })!;
          snapshotContext.clearRect(0, 0, snapshot.width, snapshot.height);
          snapshotContext.drawImage(output, 0, 0);
          cached = {
            region,
            values: photo.adjustments,
            aberration: previewFrame?.aberration,
            mask,
            before,
            view,
            source: snapshot,
          };
          processed.current = cached;
        }
        source = cached.source;
        x = Math.round(left - region.origin[0]);
        y = Math.round(top - region.origin[1]);
      } else {
        // Keep region selection and panning responsive even during the first native read.
        const overview = previewFrame?.canvas ?? bitmap;
        if (overview) {
          source = overview;
          const width = overview.width,
            height = overview.height;
          x = (left / fullWidth) * width;
          y = (top / fullHeight) * height;
          sw = (w / fullWidth) * width;
          sh = (h / fullHeight) * height;
        }
      }
      if (!source) return;
      // Resizing clears a canvas. Keep its previous frame until a replacement is ready.
      if (target.width !== size.width) target.width = size.width;
      if (target.height !== size.height) target.height = size.height;
      const context = target.getContext("2d")!;
      context.imageSmoothingEnabled = !covered;
      context.clearRect(0, 0, size.width, size.height);
      context.drawImage(
        source,
        x,
        y,
        sw,
        sh,
        (size.width - w * zoom) / 2,
        (size.height - h * zoom) / 2,
        w * zoom,
        h * zoom,
      );
      if (covered) setError("");
    } catch (e) {
      setError(String(e));
    }
  }, [
    active,
    region,
    covered,
    photo.adjustments,
    previewFrame,
    bitmap,
    mask,
    before,
    size,
    zoom,
    point,
    view,
    fullWidth,
    fullHeight,
    info?.whiteBalance,
  ]);
  const sampleViewport: DetailViewport = {
    width: Math.min(1, size.width / zoom / (fullWidth ?? 1)),
    height: Math.min(1, size.height / zoom / (fullHeight ?? 1)),
    fullWidth: fullWidth ?? 1,
    fullHeight: fullHeight ?? 1,
  };
  useEffect(() => {
    if (active && !animating && fullWidth && fullHeight)
      onViewportChange({
        width: Math.min(1, targetSize.width / zoom / fullWidth),
        height: Math.min(1, targetSize.height / zoom / fullHeight),
        fullWidth,
        fullHeight,
      });
  }, [
    active,
    animating,
    fullWidth,
    fullHeight,
    targetSize.width,
    targetSize.height,
    zoom,
    onViewportChange,
  ]);
  const cancelDrag = () => {
    const current = drag.current;
    drag.current = undefined;
    if (current) onPointChange(current.original);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || !fullWidth || !fullHeight) return;
    onPointChange(
      clampDetailPoint(
        {
          x: current.point.x - (event.clientX - current.x) / zoom / fullWidth,
          y: current.point.y - (event.clientY - current.y) / zoom / fullHeight,
        },
        sampleViewport,
      ),
    );
  };
  return (
    <div
      ref={viewport}
      role="group"
      tabIndex={0}
      aria-label={translateUi("原尺寸细节视图")}
      data-detail-quality={covered ? "original" : "preview"}
      aria-description={translateUi("拖动平移原片区域，方向键移动，Home 回到中心，Esc 退出检查")}
      className="relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden bg-black/10 outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      onPointerDown={(event) => {
        if (event.button !== 0 || !fullWidth || !fullHeight) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          point: clampDetailPoint(point, sampleViewport),
          original: point,
        };
      }}
      onPointerMove={move}
      onPointerUp={(event) => {
        if (drag.current?.pointerId !== event.pointerId) return;
        move(event);
        drag.current = undefined;
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={cancelDrag}
      onLostPointerCapture={cancelDrag}
      onKeyDown={(event) => {
        if (event.key === "Escape" && drag.current) {
          event.preventDefault();
          event.stopPropagation();
          cancelDrag();
          return;
        }
        if (!fullWidth || !fullHeight) return;
        if (event.key === "Home") {
          event.preventDefault();
          event.stopPropagation();
          onPointChange({ x: 0.5, y: 0.5 });
        } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          const step = event.shiftKey ? 64 : 16;
          const center = clampDetailPoint(point, sampleViewport);
          onPointChange(
            clampDetailPoint(
              {
                x:
                  center.x +
                  (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0) /
                    fullWidth,
                y:
                  center.y +
                  (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0) /
                    fullHeight,
              },
              sampleViewport,
            ),
          );
        }
      }}
    >
      <canvas
        ref={canvas}
        aria-label={translateUi("原尺寸细节预览")}
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 [image-rendering:pixelated]"
        style={{ width: size.width, height: size.height }}
      />
      {samplingFallback && (
        <div
          role="status"
          className="pointer-events-none absolute top-2 left-2 rounded-md bg-background/90 px-2 py-1 text-[10px] shadow-sm"
        >
          {hasActiveLensBlur(photo.adjustments?.lensBlur)
            ? translateUi("镜头模糊预览")
            : translateUi("光学校正预览")}{" "}
          {translateUi("· 超出原尺寸取样范围")}
        </div>
      )}
      {showUpdating && !covered && !error && (
        <div
          role="status"
          className="pointer-events-none absolute top-2 left-2 flex items-center rounded-md bg-background/90 px-2 py-1 text-[10px] shadow-sm"
        >
          {translateUi("预览 · 原尺寸更新中")}
        </div>
      )}
      {error && (
        <div
          role="alert"
          title={uiMessage(error)}
          className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-background/90 px-2 py-1 text-[10px] text-muted-foreground shadow-sm"
        >
          {translateUi("原尺寸预览暂不可用")}
        </div>
      )}
      {covered && (before || mask) && (
        <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 text-[10px] text-white">
          {before
            ? translateUi("{{v1}}处理前", [
                view === "sharpen" ? translateUi("锐化") : translateUi("降噪"),
              ])
            : translateUi("锐化边缘蒙版")}
        </span>
      )}
    </div>
  );
}
