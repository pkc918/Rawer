import { uiMessage, useUiText } from "@/i18n/uiText";
import { MaskOverlay } from "./MaskOverlay";
import type { MaskOverlayHandle, PhotoMask } from "@/features/editor/masks";
import { RetouchOverlay, SpotVisualization } from "./RetouchOverlay";
import type { RetouchOverlayHandle, RetouchStroke } from "@/features/editor/retouch";
import { GeometryGuides } from "./GeometryGuides";
import {
  geometryCss,
  geometryMatrix,
  invertGeometry,
  projectGeometry,
  transposePhoto,
  type GeometryGuide,
} from "@/features/editor/geometry";
import { CropOverlay } from "./CropOverlay";
import {
  constrainGeometryCrop,
  defaultCrop,
  resolveCrop,
  rotateCropPoint,
  type CropSettings,
} from "@/features/editor/crop";
import { LensBlurOverlay } from "./LensBlurOverlay";
import {
  clampDetailPoint,
  detailSelectionRect,
  type DetailViewport,
} from "@/features/editor/detail-inspector";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type Ref,
} from "react";
import { FileImage, ImageOff, LoaderCircle } from "lucide-react";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import { cn } from "@/lib/utils";
import { previewFilter } from "@/features/editor/editor-state";
import type { RawPreviewFrame } from "@/features/editor/raw-preview-renderer";
import { PreviewImage } from "@/components/editor/PreviewImage";
import { ClippingOverlay } from "@/components/editor/ClippingOverlay";
import { OriginalCompare } from "@/components/editor/OriginalCompare";
import type { PhotoAnalysis } from "@/features/editor/use-photo-analysis";
import type { ClippingWarnings, PhotoSample } from "@/features/editor/histogram";
import {
  fitCanvas,
  zoomCanvas,
  type CanvasView,
  type Point,
} from "@/features/editor/canvas-viewport";

type CanvasBrush = {
  size?: number;
  onStart: (point: Point, aspect: number, sampleOnly?: boolean) => boolean;
  onMove: (point: Point, aspect: number, final?: boolean) => void;
  onEnd: (cancel: boolean) => void;
  onHover?: (point: Point | undefined, aspect: number) => void;
};

export function EditorCanvas({
  onImageSize,
  cropTool,
  geometryGuides,
  photo,
  frame,
  adjustments,
  comparison,
  loadingMessage,
  errorMessage,
  onZoomChange,
  className,
  fitAreaClassName,
  analysis,
  warnings = { shadows: false, highlights: false },
  onSample,
  targetAdjustment,
  detailSelection,
  opticsGrid = false,
  lensBlurTool,
  retouchBrush,
  retouchOverlay,
  maskBrush,
  maskOverlay,
  maskOverlayRef,
  retouchMarks,
  spotView,
  lensBlurDepth = false,
}: {
  onImageSize?: (size: { width: number; height: number }) => void;
  cropTool?: {
    value: CropSettings;
    grid: boolean;
    onChange: (value: CropSettings) => void;
    straighten?: boolean;
    onStraightenDone?: () => void;
  };
  geometryGuides?: { values: GeometryGuide[]; onAdd: (guide: GeometryGuide) => void };
  photo: ProjectPhoto;
  loadingMessage?: string;
  errorMessage?: string;
  opticsGrid?: boolean;
  lensBlurDepth?: boolean;
  lensBlurTool?: CanvasBrush;
  retouchBrush?: CanvasBrush;
  retouchOverlay?: Ref<RetouchOverlayHandle>;
  maskBrush?: CanvasBrush;
  maskOverlay?: Pick<PhotoMask, "components" | "inverted">;
  maskOverlayRef?: Ref<MaskOverlayHandle>;
  retouchMarks?: readonly RetouchStroke[];
  spotView?: { pixels: ImageData; threshold: number };
  frame?: RawPreviewFrame;
  adjustments: PhotoAdjustments;
  comparison?: {
    position: number;
    onChange: (position: number) => void;
  };
  onZoomChange: (scale: number) => void;
  className?: string;
  fitAreaClassName?: string;
  analysis?: PhotoAnalysis;
  warnings?: ClippingWarnings;
  onSample?: (point?: PhotoSample) => void;
  detailSelection?: {
    point: Point;
    viewport: DetailViewport;
    onChange: (point: Point) => void;
    onAnchorChange?: (point: Point) => void;
  };
  targetAdjustment?: {
    onStart: (point: PhotoSample) => boolean;
    onDrag: (deltaY: number) => void;
    onEnd: (cancel: boolean) => void;
  };
}) {
  const translateUi = useUiText();
  const brushTool = maskBrush ?? retouchBrush ?? lensBlurTool;
  const [failedSource, setFailedSource] = useState<string>();
  const failed = Boolean(photo.previewUrl && failedSource === photo.previewUrl);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const transposed = transposePhoto(adjustments.geometry);
  const displayWidth = transposed ? size.height : size.width;
  const displayHeight = transposed ? size.width : size.height;
  const aspect = displayWidth / displayHeight;
  const geometry = geometryMatrix(adjustments.geometry, size.width / size.height);
  const inverseGeometry = geometry && invertGeometry(geometry);
  const transform = geometryCss(geometry, size.width, size.height, displayWidth, displayHeight);
  const savedCrop = cropTool?.value ?? resolveCrop(adjustments.crop);
  const angle = savedCrop.angle;
  const constrain =
    adjustments.geometry?.constrainCrop && inverseGeometry
      ? (box: CropSettings) => constrainGeometryCrop(box, inverseGeometry, aspect)
      : undefined;
  const selectedCrop = constrain?.(savedCrop) ?? savedCrop;
  const crop = cropTool ? defaultCrop : selectedCrop;
  const cropBox = useRef(crop);
  cropBox.current = crop;
  const transposeRef = useRef(transposed);
  transposeRef.current = transposed;
  function sourcePoint(point: Point) {
    const rotated = rotateCropPoint(point, -angle, aspect);
    return inverseGeometry ? projectGeometry(inverseGeometry, rotated) : rotated;
  }
  function canvasPoint(point: Point) {
    return rotateCropPoint(geometry ? projectGeometry(geometry, point) : point, angle, aspect);
  }
  const sizeCallback = useRef(onImageSize);
  sizeCallback.current = onImageSize;
  useEffect(() => {
    if (size.width && size.height) sizeCallback.current?.(size);
  }, [size]);
  const [view, setView] = useState<CanvasView>({ x: 0, y: 0, scale: 1 });
  const [dragging, setDragging] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const brushPoint = useRef<Point | undefined>(undefined);
  const brushCursor = useRef<HTMLDivElement>(null);
  // Pointer feedback must not wait for React or image rendering.
  function moveBrushCursor(point?: Point) {
    brushPoint.current = point;
    const cursor = brushCursor.current;
    if (!cursor) return;
    cursor.style.visibility = point && !spaceHeld ? "visible" : "hidden";
    if (point)
      cursor.style.transform = `translate3d(${point.x * size.width}px, ${point.y * size.height}px, 0) translate(-50%, -50%)`;
  }
  useLayoutEffect(() => {
    moveBrushCursor(brushPoint.current);
  }, [spaceHeld, size, view, brushTool?.size]);
  const brushDrag = useRef<number | undefined>(undefined);
  const currentBrushTool = useRef(brushTool);
  currentBrushTool.current = brushTool;
  useEffect(() => {
    const cancel = () => {
      if (brushDrag.current !== undefined) {
        brushDrag.current = undefined;
        currentBrushTool.current?.onEnd(true);
      }
    };
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, []);
  useEffect(() => {
    if (!brushTool) {
      brushDrag.current = undefined;
      moveBrushCursor();
    }
  }, [Boolean(brushTool)]);
  const detailDrag = useRef<
    | {
        pointerId: number;
        start: Point;
        base: Point;
        original: Point;
        clientX: number;
        clientY: number;
      }
    | undefined
  >(undefined);
  const viewport = useRef<HTMLDivElement>(null);
  const fitArea = useRef<HTMLDivElement>(null);
  const imageSurface = useRef<HTMLDivElement>(null);
  const lastSample = useRef<PhotoSample | undefined>(undefined);
  const sampleCallback = useRef(onSample);
  sampleCallback.current = onSample;
  const currentView = useRef(view);
  const imageSize = useRef(size);
  const fitted = useRef(true);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ view: CanvasView; anchor: Point } | null>(null);
  const targetDrag = useRef<{ pointerId: number; lastY: number; delta: number } | undefined>(
    undefined,
  );

  function photoPoint(clientX: number, clientY: number, clamp = false): PhotoSample | undefined {
    const bounds = imageSurface.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    const u = (clientX - bounds.left) / bounds.width,
      v = (clientY - bounds.top) / bounds.height;
    if (!clamp && (u < 0 || u > 1 || v < 0 || v > 1)) return;
    const { x, y } = sourcePoint({ x: crop.x + u * crop.width, y: crop.y + v * crop.height });
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    return clamp
      ? { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
      : x >= 0 && x < 1 && y >= 0 && y < 1
        ? { x, y }
        : undefined;
  }
  const extension = photo.name.split(".").pop()?.toUpperCase() || translateUi("图片");
  const hasPreview = Boolean(frame || (photo.previewUrl && !failed));

  useLayoutEffect(() => {
    if (!detailSelection?.onAnchorChange) return;
    const bounds = imageSurface.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    const point = canvasPoint(clampDetailPoint(detailSelection.point, detailSelection.viewport));
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    detailSelection.onAnchorChange({
      x: bounds.left + ((point.x - crop.x) / crop.width) * bounds.width,
      y: bounds.top + ((point.y - crop.y) / crop.height) * bounds.height,
    });
  }, [
    view,
    size,
    angle,
    adjustments.geometry,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    detailSelection?.point.x,
    detailSelection?.point.y,
    detailSelection?.viewport.width,
    detailSelection?.viewport.height,
    detailSelection?.onAnchorChange,
  ]);
  useEffect(() => {
    const blur = () => setSpaceHeld(false);
    window.addEventListener("blur", blur);
    return () => window.removeEventListener("blur", blur);
  }, []);
  useEffect(() => {
    if (detailSelection) return;
    const active = detailDrag.current;
    detailDrag.current = undefined;
    setSpaceHeld(false);
    if (active && viewport.current?.hasPointerCapture(active.pointerId))
      viewport.current.releasePointerCapture(active.pointerId);
  }, [Boolean(detailSelection)]);
  useEffect(() => {
    onZoomChange(view.scale);
  }, [view.scale, onZoomChange]);

  const updateView = useCallback((next: CanvasView) => {
    sampleCallback.current?.();
    lastSample.current = undefined;
    currentView.current = next;
    setView(next);
  }, []);

  const fit = useCallback(() => {
    const bounds = viewport.current?.getBoundingClientRect();
    if (!bounds) return;
    const available = fitArea.current?.getBoundingClientRect() ?? bounds;
    fitted.current = true;
    const { scale } = fitCanvas(
      {
        width:
          (transposeRef.current ? imageSize.current.height : imageSize.current.width) *
          cropBox.current.width,
        height:
          (transposeRef.current ? imageSize.current.width : imageSize.current.height) *
          cropBox.current.height,
      },
      available,
    );
    updateView({
      x: available.left - bounds.left + (available.width - bounds.width) / 2,
      y: available.top - bounds.top + (available.height - bounds.height) / 2,
      scale,
    });
  }, [updateView]);

  useLayoutEffect(() => {
    fit();
  }, [crop.x, crop.y, crop.width, crop.height, transposed, fit]);

  const updateSize = useCallback(
    (width: number, height: number) => {
      if (imageSize.current.width === width && imageSize.current.height === height) return;
      const dimensions = { width, height };
      imageSize.current = dimensions;
      setSize(dimensions);
      fit();
    },
    [fit],
  );

  useLayoutEffect(() => {
    if (frame)
      updateSize(
        frame.imageSize?.width ?? frame.canvas.width,
        frame.imageSize?.height ?? frame.canvas.height,
      );
  }, [frame, updateSize]);

  function localPoint(x: number, y: number): Point {
    const bounds = viewport.current!.getBoundingClientRect();
    return { x: x - bounds.left - bounds.width / 2, y: y - bounds.top - bounds.height / 2 };
  }

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (fitted.current) fit();
    });
    observer.observe(element);
    if (fitArea.current) observer.observe(fitArea.current);
    const onWheel = (event: WheelEvent) => {
      if (!hasPreview || !imageSize.current.width) return;
      event.preventDefault();
      if (gesture.current) return;
      fitted.current = false;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      if (event.shiftKey) {
        updateView({
          ...currentView.current,
          x: currentView.current.x - event.deltaX * unit,
          y: currentView.current.y - event.deltaY * unit,
        });
      } else {
        const factor = Math.exp(
          Math.max(-1, Math.min(1, -event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.002))),
        );
        updateView(
          zoomCanvas(
            currentView.current,
            currentView.current.scale * factor,
            localPoint(event.clientX, event.clientY),
          ),
        );
      }
    };
    // WKWebView also exposes native trackpad pinch events.
    const onGestureStart = (event: Event) => {
      if (!hasPreview || !imageSize.current.width) return;
      event.preventDefault();
      // Touch pointers handle their own pinch; native trackpads use GestureEvent.
      if (pointers.current.size) return;
      const point = event as Event & { clientX: number; clientY: number };
      gesture.current = {
        view: currentView.current,
        anchor: localPoint(point.clientX, point.clientY),
      };
      fitted.current = false;
    };
    const onGestureChange = (event: Event) => {
      if (!gesture.current) {
        if (pointers.current.size) event.preventDefault();
        return;
      }
      event.preventDefault();
      const scale = (event as Event & { scale: number }).scale;
      if (Number.isFinite(scale) && scale > 0)
        updateView(
          zoomCanvas(
            gesture.current.view,
            gesture.current.view.scale * scale,
            gesture.current.anchor,
          ),
        );
    };
    const onGestureEnd = (event: Event) => {
      if (gesture.current || pointers.current.size) event.preventDefault();
      gesture.current = null;
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("gesturestart", onGestureStart, { passive: false });
    element.addEventListener("gesturechange", onGestureChange, { passive: false });
    element.addEventListener("gestureend", onGestureEnd, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("gesturestart", onGestureStart);
      element.removeEventListener("gesturechange", onGestureChange);
      element.removeEventListener("gestureend", onGestureEnd);
    };
  }, [fit, hasPreview, updateView]);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (
      !hasPreview ||
      !imageSize.current.width ||
      (event.pointerType !== "touch" && event.button !== 0 && event.button !== 1)
    )
      return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    if (brushTool && event.button !== 1 && !spaceHeld) {
      const point = photoPoint(event.clientX, event.clientY);
      if (
        point &&
        brushDrag.current === undefined &&
        brushTool.onStart(point, size.width / size.height, event.altKey)
      ) {
        brushDrag.current = event.pointerId;
        moveBrushCursor(point);
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      return;
    }
    if (detailSelection && event.button !== 1 && !spaceHeld) {
      const point = photoPoint(event.clientX, event.clientY);
      if (!point || detailDrag.current) return;
      const rect = detailSelectionRect(detailSelection.point, detailSelection.viewport);
      const hit =
        point.x >= rect.x &&
        point.x <= rect.x + rect.width &&
        point.y >= rect.y &&
        point.y <= rect.y + rect.height;
      const base = hit
        ? clampDetailPoint(detailSelection.point, detailSelection.viewport)
        : clampDetailPoint(point, detailSelection.viewport);
      detailDrag.current = {
        pointerId: event.pointerId,
        start: point,
        base,
        original: detailSelection.point,
        clientX: event.clientX,
        clientY: event.clientY,
      };
      if (!hit) detailSelection.onChange(base);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (targetAdjustment && event.button !== 1) {
      const point = photoPoint(event.clientX, event.clientY);
      lastSample.current = point;
      if (!point || targetDrag.current || !targetAdjustment.onStart(point)) return;
      targetDrag.current = { pointerId: event.pointerId, lastY: event.clientY, delta: 0 };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setDragging(true);
    onSample?.();
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (brushTool) {
      const point = photoPoint(event.clientX, event.clientY);
      moveBrushCursor(point);
      if (brushDrag.current === event.pointerId) {
        if (point) brushTool.onMove(point, size.width / size.height);
        return;
      }
      brushTool.onHover?.(point, size.width / size.height);
      // Hovering a brush should not update the histogram or the editor page.
      if (!pointers.current.has(event.pointerId)) {
        lastSample.current = point;
        return;
      }
    }
    if (detailDrag.current?.pointerId === event.pointerId && detailSelection) {
      const point = photoPoint(event.clientX, event.clientY, true),
        drag = detailDrag.current;
      if (point)
        detailSelection.onChange(
          clampDetailPoint(
            { x: drag.base.x + point.x - drag.start.x, y: drag.base.y + point.y - drag.start.y },
            detailSelection.viewport,
          ),
        );
      return;
    }
    if (targetDrag.current?.pointerId === event.pointerId) {
      const drag = targetDrag.current;
      drag.delta += (event.clientY - drag.lastY) * (event.shiftKey ? 0.1 : 1);
      drag.lastY = event.clientY;
      targetAdjustment?.onDrag(drag.delta);
      return;
    }
    const previous = pointers.current.get(event.pointerId);
    if (!previous) {
      const bounds = imageSurface.current?.getBoundingClientRect();
      if (event.pointerType === "touch" || !bounds?.width || !bounds.height) return;
      lastSample.current = photoPoint(event.clientX, event.clientY);
      onSample?.(lastSample.current);
      return;
    }
    const before = [...pointers.current.values()];
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = [...pointers.current.values()];
    fitted.current = false;
    if (after.length === 1) {
      updateView({
        ...currentView.current,
        x: currentView.current.x + event.clientX - previous.x,
        y: currentView.current.y + event.clientY - previous.y,
      });
    } else if (after.length === 2) {
      const center = (points: Point[]) => ({
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2,
      });
      const distance = (points: Point[]) =>
        Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      const from = center(before),
        to = center(after);
      const ratio = distance(after) / Math.max(1, distance(before));
      const next = zoomCanvas(
        currentView.current,
        currentView.current.scale * ratio,
        localPoint(from.x, from.y),
      );
      updateView({ ...next, x: next.x + to.x - from.x, y: next.y + to.y - from.y });
    }
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (brushDrag.current === event.pointerId) {
      // Include the final point even when the browser coalesces move events.
      const point = photoPoint(event.clientX, event.clientY);
      if (point && event.type === "pointerup")
        brushTool?.onMove(point, size.width / size.height, true);
      brushDrag.current = undefined;
      brushTool?.onEnd(event.type !== "pointerup");
    }
    if (detailDrag.current?.pointerId === event.pointerId) {
      if (event.type !== "pointerup") detailSelection?.onChange(detailDrag.current.original);
      else if (
        detailSelection &&
        Math.hypot(
          event.clientX - detailDrag.current.clientX,
          event.clientY - detailDrag.current.clientY,
        ) < 3
      ) {
        const point = photoPoint(event.clientX, event.clientY, true);
        if (point) detailSelection.onChange(clampDetailPoint(point, detailSelection.viewport));
      }
      detailDrag.current = undefined;
    }
    if (targetDrag.current?.pointerId === event.pointerId) {
      targetDrag.current = undefined;
      targetAdjustment?.onEnd(event.type !== "pointerup");
    }
    pointers.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(pointers.current.size > 0);
  }
  return (
    <div
      ref={viewport}
      aria-label={translateUi("图片画布")}
      tabIndex={0}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerLeave={() => {
        moveBrushCursor();
        brushTool?.onHover?.(undefined, size.width / size.height);
        lastSample.current = undefined;
        onSample?.();
      }}
      onPointerUp={pointerEnd}
      onPointerCancel={pointerEnd}
      onLostPointerCapture={pointerEnd}
      onDoubleClick={() => {
        if (!cropTool && !targetAdjustment && !detailSelection && !brushTool) fit();
      }}
      onKeyDown={(event) => {
        if (!hasPreview) return;
        if (cropTool && event.key === " ") {
          event.preventDefault();
          setSpaceHeld(true);
          return;
        }
        if (brushTool) {
          if (event.key === "Escape" && brushDrag.current !== undefined) {
            event.preventDefault();
            event.stopPropagation();
            brushDrag.current = undefined;
            brushTool.onEnd(true);
            return;
          }
          if (event.key === " ") {
            event.preventDefault();
            setSpaceHeld(true);
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            if (
              brushTool.onStart(lastSample.current ?? { x: 0.5, y: 0.5 }, size.width / size.height)
            )
              brushTool.onEnd(false);
            return;
          }
        }
        if (detailSelection) {
          if (event.key === "Escape" && detailDrag.current) {
            event.preventDefault();
            event.stopPropagation();
            detailSelection.onChange(detailDrag.current.original);
            detailDrag.current = undefined;
            return;
          }
          if (event.key === " ") {
            event.preventDefault();
            setSpaceHeld(true);
            return;
          }
          if (event.key === "Home") {
            event.preventDefault();
            event.stopPropagation();
            detailSelection.onChange({ x: 0.5, y: 0.5 });
            return;
          }
          if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            const step = event.shiftKey ? 64 : 16;
            const point = clampDetailPoint(detailSelection.point, detailSelection.viewport);
            detailSelection.onChange(
              clampDetailPoint(
                {
                  x:
                    point.x +
                    (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0) /
                      detailSelection.viewport.fullWidth,
                  y:
                    point.y +
                    (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0) /
                      detailSelection.viewport.fullHeight,
                },
                detailSelection.viewport,
              ),
            );
            return;
          }
        }
        if (targetAdjustment && ["ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          if (
            !targetDrag.current &&
            lastSample.current &&
            targetAdjustment.onStart(lastSample.current)
          ) {
            targetAdjustment.onDrag((event.key === "ArrowUp" ? -2 : 2) * (event.shiftKey ? 10 : 1));
            targetAdjustment.onEnd(false);
          }
          return;
        }
        if (event.key === "0" || event.key === "Home") {
          event.preventDefault();
          fit();
        }
        if (["+", "=", "-", "_", "1"].includes(event.key)) {
          event.preventDefault();
          fitted.current = false;
          updateView(
            zoomCanvas(
              currentView.current,
              event.key === "1"
                ? 1
                : currentView.current.scale * (["-", "_"].includes(event.key) ? 1 / 1.2 : 1.2),
              { x: 0, y: 0 },
            ),
          );
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " ") {
          event.preventDefault();
          setSpaceHeld(false);
        }
      }}
      onBlur={() => setSpaceHeld(false)}
      className={cn(
        "relative z-10 min-h-0 min-w-0 flex-1 touch-none overflow-hidden bg-editor-canvas shadow-[0_2px_16px_rgb(0_0_0/0.04)] outline-none select-none [--canvas-grid:rgb(0_0_0/0.04)] dark:shadow-[0_2px_16px_rgb(0_0_0/0.16)] dark:[--canvas-grid:rgb(255_255_255/0.04)]",
        className,
      )}
      style={{
        cursor: hasPreview
          ? targetAdjustment || ((detailSelection || brushTool) && !spaceHeld)
            ? "crosshair"
            : dragging
              ? "grabbing"
              : "grab"
          : "default",
        backgroundImage: cropTool
          ? "none"
          : "linear-gradient(to right, var(--canvas-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--canvas-grid) 1px, transparent 1px)",
        backgroundSize: `${40 * 2 ** (((Math.log2(view.scale) % 1) + 1) % 1)}px ${40 * 2 ** (((Math.log2(view.scale) % 1) + 1) % 1)}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      <div
        ref={fitArea}
        aria-hidden="true"
        className={cn("pointer-events-none invisible absolute inset-0", fitAreaClassName)}
      />
      {hasPreview ? (
        <div
          ref={imageSurface}
          className="absolute top-1/2 left-1/2 origin-top-left will-change-transform"
          style={{
            width: displayWidth * crop.width,
            height: displayHeight * crop.height,
            opacity: size.width ? 1 : 0,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale}) translate(-50%, -50%)`,
          }}
        >
          <div className="absolute inset-0 overflow-hidden">
            <div
              className="absolute overflow-hidden"
              style={{
                width: displayWidth,
                height: displayHeight,
                left: -crop.x * displayWidth,
                top: -crop.y * displayHeight,
                transform: `rotate(${angle}deg)`,
                transformOrigin: "center",
              }}
            >
              <div
                className="absolute top-0 left-0 origin-top-left"
                style={{ width: size.width, height: size.height, transform }}
              >
                <PreviewImage
                  direct
                  frame={frame}
                  src={photo.previewUrl}
                  alt={translateUi("当前编辑照片")}
                  draggable={false}
                  onError={() => setFailedSource(photo.previewUrl)}
                  onLoad={(event) => {
                    updateSize(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
                  }}
                  className="pointer-events-none block size-full max-w-none"
                  style={{
                    filter: frame || photo.isRaw ? undefined : previewFilter(adjustments),
                    imageRendering: view.scale >= 1 && !frame?.imageSize ? "pixelated" : "auto",
                  }}
                />
                {maskOverlay && size.width > 0 && size.height > 0 && (
                  <MaskOverlay
                    ref={maskOverlayRef}
                    mask={maskOverlay}
                    aspect={size.width / size.height}
                  />
                )}
                {lensBlurDepth && adjustments.lensBlur && (
                  <LensBlurOverlay
                    settings={adjustments.lensBlur}
                    aspect={size.width / size.height}
                  />
                )}
                {spotView && <SpotVisualization {...spotView} />}
                {(retouchOverlay || Boolean(retouchMarks?.length)) && (
                  <RetouchOverlay
                    key={retouchOverlay ? "brush" : "marks"}
                    ref={retouchOverlay}
                    marks={retouchMarks}
                    width={size.width}
                    height={size.height}
                  />
                )}
                <ClippingOverlay analysis={analysis} warnings={warnings} />
                {brushTool?.size && (
                  <div
                    ref={brushCursor}
                    aria-hidden="true"
                    data-brush-cursor
                    className="pointer-events-none invisible absolute top-0 left-0 rounded-full border-white shadow-[0_0_0_1px_rgb(0_0_0/0.65)] will-change-transform"
                    style={{
                      width: `${brushTool.size * Math.min(1, size.height / size.width)}%`,
                      height: `${brushTool.size * Math.min(1, size.width / size.height)}%`,
                      borderWidth: 1 / view.scale,
                    }}
                  />
                )}
                {opticsGrid && (
                  <svg
                    aria-label={translateUi("光学畸变参考网格")}
                    className="pointer-events-none absolute inset-0 size-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) => (
                      <path
                        key={n}
                        d={`M ${n} 0 V 100 M 0 ${n} H 100`}
                        fill="none"
                        stroke="white"
                        strokeOpacity="0.7"
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                        style={{ filter: "drop-shadow(0 0 1px black)" }}
                      />
                    ))}
                  </svg>
                )}
                {detailSelection &&
                  (() => {
                    const rect = detailSelectionRect(
                      detailSelection.point,
                      detailSelection.viewport,
                    );
                    return (
                      <div
                        aria-label={translateUi("细节取样区域")}
                        className="pointer-events-none absolute border-solid border-white shadow-[0_0_0_1px_rgb(0_0_0/0.7)]"
                        style={{
                          left: `${rect.x * 100}%`,
                          top: `${rect.y * 100}%`,
                          width: `${rect.width * 100}%`,
                          height: `${rect.height * 100}%`,
                          borderWidth: 2 / view.scale,
                        }}
                      />
                    );
                  })()}
              </div>
            </div>
            {comparison && (
              <OriginalCompare
                photo={photo}
                size={{ width: displayWidth, height: displayHeight }}
                sourceSize={size}
                crop={crop}
                angle={angle}
                geometryTransform={transform}
                scale={view.scale}
                position={comparison.position}
                onPositionChange={comparison.onChange}
                surface={imageSurface}
              />
            )}
            {geometryGuides && !spaceHeld && (
              <GeometryGuides
                guides={geometryGuides.values}
                scale={view.scale}
                onAdd={geometryGuides.onAdd}
                toSource={sourcePoint}
                toCanvas={canvasPoint}
              />
            )}
          </div>
          {cropTool && (
            <CropOverlay
              value={selectedCrop}
              grid={cropTool.grid}
              scale={view.scale}
              onChange={cropTool.onChange}
              constrain={constrain}
              guiding={Boolean(geometryGuides)}
              panning={spaceHeld}
              imageAspect={aspect}
              straighten={cropTool.straighten}
              onStraightenDone={cropTool.onStraightenDone}
            />
          )}
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          {loadingMessage && !errorMessage ? (
            <LoaderCircle
              className="size-9 animate-spin motion-reduce:animate-none"
              strokeWidth={1.25}
              aria-hidden="true"
            />
          ) : failed || errorMessage ? (
            <ImageOff className="size-9" strokeWidth={1.25} aria-hidden="true" />
          ) : (
            <FileImage className="size-9" strokeWidth={1.25} aria-hidden="true" />
          )}
          <p
            role={errorMessage ? "alert" : loadingMessage ? "status" : undefined}
            className="text-sm font-medium"
          >
            {errorMessage
              ? translateUi("暂时无法显影这张照片")
              : (loadingMessage ??
                (failed
                  ? translateUi("暂时无法预览这张照片")
                  : translateUi("{{v1}} 照片", [extension])))}
          </p>
          <p className="text-xs">
            {errorMessage
              ? uiMessage(errorMessage)
              : loadingMessage
                ? translateUi("正在处理原尺寸数据，请稍候")
                : failed
                  ? translateUi("可以切换到其他照片继续编辑")
                  : translateUi("暂不支持此格式的预览")}
          </p>
        </div>
      )}
      {hasPreview && loadingMessage && !frame && (
        <p
          role="status"
          className="pointer-events-none absolute top-3 left-3 rounded bg-black/65 px-2 py-1 text-xs text-white"
        >
          {loadingMessage}
        </p>
      )}
    </div>
  );
}
