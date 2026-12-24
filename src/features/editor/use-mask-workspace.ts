import { uiText } from "@/i18n/uiText";
import { useEffect, useRef, useState } from "react";
import type { DepthMap } from "@rawer/shared";
import { useMaskSelection, type FieldTarget, type FieldTool } from "./use-mask-selection";
import { createId } from "@/lib/id";
import type { Point } from "./canvas-viewport";
import { PreviewFrameQueue } from "./preview-frame-queue";
import { brushDistance, retouchRadius } from "./retouch";
import {
  defaultMaskAdjustments,
  defaultMasks,
  maxMaskComponents,
  maxMaskPoints,
  maxMaskTotalPoints,
  maxMasks,
  validateMasks,
  type MaskComponent,
  type MaskOverlayHandle,
  type RangeMaskShape,
  type SmartMaskShape,
  type MaskSettings,
  type MaskTool,
  type PhotoMask,
} from "./masks";

export type MaskIntent =
  | { tool: MaskTool; action: "new" | "add" | "subtract" }
  | { tool: MaskTool; action: "replace"; index: number };

type DrawingComponent = Extract<MaskComponent, { kind: MaskTool }>;
const emptyOverlay = { components: [] as MaskComponent[], inverted: false };

type Gesture = {
  photoId: string;
  maskId?: string;
  intent: MaskIntent;
  component: DrawingComponent;
  pointLimit: number;
};

export function useMaskWorkspace({
  photoId,
  active,
  settings = defaultMasks,
  source,
  depthMap,
  onChange,
}: {
  photoId?: string;
  active: boolean;
  settings?: MaskSettings;
  source?: HTMLCanvasElement | string;
  depthMap?: DepthMap;
  onChange: (next: MaskSettings) => void;
}) {
  const [selection, setSelection] = useState<{ photoId: string; maskId: string }>();
  const [intent, setIntent] = useState<MaskIntent & { maskId?: string }>();
  const [showOverlay, setShowOverlay] = useState(true);
  const [size, setSize] = useState(28);
  const [feather, setFeather] = useState(65);
  const [rangeSelection, setRangeSelection] = useState<{ maskId: string; index: number }>();
  const [frames] = useState(() => new PreviewFrameQueue());
  const gesture = useRef<Gesture>(undefined);
  const overlayRef = useRef<MaskOverlayHandle>(null);
  const selected =
    (selection?.photoId === photoId &&
      settings.items.find((mask) => mask.id === selection?.maskId)) ||
    settings.items[0];
  const drawing =
    intent && (intent.action === "new" || (selected?.enabled && intent.maskId === selected.id))
      ? intent
      : undefined;
  const radius = Math.max(0.001, retouchRadius(size));
  const pointCount = settings.items.reduce(
    (total, mask) =>
      total +
      mask.components.reduce(
        (count, shape) => count + (shape.kind === "brush" ? shape.points.length : 0),
        0,
      ),
    0,
  );

  function newMask(component: MaskComponent) {
    if (!photoId || settings.items.length >= maxMasks) throw new Error("已达到蒙版数量上限");
    const id = createId();
    let number = settings.items.length + 1;
    let name = uiText("蒙版 {{v1}}", [number]);
    while (settings.items.some((mask) => mask.name === name)) {
      name = uiText("蒙版 {{v1}}", [++number]);
    }
    const mask = {
      id,
      name,
      enabled: true,
      inverted: false,
      adjustments: { ...defaultMaskAdjustments },
      components: [component],
    };
    const next = { items: [...settings.items, mask] };
    validateMasks(next);
    onChange(next);
    setSelection({ photoId, maskId: id });
    return id;
  }

  function applyField(target: FieldTarget, shape: RangeMaskShape | SmartMaskShape) {
    if (target.action === "new") {
      const id = newMask({ ...shape, operation: "add" });
      if (shape.kind === "range") setRangeSelection({ maskId: id, index: 0 });
    } else {
      const mask = settings.items.find((item) => item.id === target.maskId);
      if (!mask?.enabled) throw new Error("所选蒙版已变更，请重新选择");
      const components = [...mask.components];
      const index = target.action === "replace" ? target.index : components.length;
      if (target.action === "replace" && components[index] !== target.component)
        throw new Error("所选蒙版组件已变更，请重新选择");
      if (target.action === "intersect" && index >= maxMaskComponents)
        throw new Error("已达到该蒙版的组件数量上限");
      components[index] = {
        ...shape,
        operation: target.action === "intersect" ? "intersect" : target.component.operation,
      };
      const next = {
        items: settings.items.map((item) => (item === mask ? { ...mask, components } : item)),
      };
      validateMasks(next);
      onChange(next);
      if (shape.kind === "range") setRangeSelection({ maskId: mask.id, index });
    }
    setShowOverlay(true);
  }

  const fields = useMaskSelection({ active, photoId, source, depthMap, onApply: applyField });

  function requestField(tool: FieldTool, target?: FieldTarget) {
    resetGesture();
    setIntent(undefined);
    fields.request(tool, target);
  }

  const rangeIndex =
    rangeSelection && rangeSelection.maskId === selected?.id
      ? rangeSelection.index
      : (selected?.components.findIndex((component) => component.kind === "range") ?? -1);
  const rangeComponent = selected?.components[rangeIndex];
  const range =
    rangeComponent?.kind === "range" ? { index: rangeIndex, component: rangeComponent } : undefined;

  function chooseRange(index: number) {
    if (!selected) return;
    setRangeSelection({ maskId: selected.id, index });
    setShowOverlay(true);
  }

  function changeRange(patch: Partial<Pick<RangeMaskShape, "min" | "max" | "feather">>) {
    if (!selected || !range) return;
    if (
      (patch.min === undefined || patch.min === range.component.min) &&
      (patch.max === undefined || patch.max === range.component.max) &&
      (patch.feather === undefined || patch.feather === range.component.feather)
    )
      return;
    const components = [...selected.components];
    components[range.index] = { ...range.component, ...patch };
    update(selected.id, { components });
  }

  function resetGesture() {
    frames.cancel();
    gesture.current = undefined;
    overlayRef.current?.preview();
  }

  useEffect(() => {
    resetGesture();
    setIntent(undefined);
    return () => frames.cancel();
  }, [active, photoId, frames]);

  function changeIntent(next?: MaskIntent) {
    fields.cancel();
    resetGesture();
    setIntent(
      next ? { ...next, maskId: next.action === "new" ? undefined : selected?.id } : undefined,
    );
    if (next) setShowOverlay(true);
  }

  function select(maskId: string) {
    if (photoId) setSelection({ photoId, maskId });
    changeIntent();
  }

  function update(maskId: string, patch: Partial<PhotoMask>) {
    onChange({
      items: settings.items.map((mask) => (mask.id === maskId ? { ...mask, ...patch } : mask)),
    });
  }

  function remove(maskId: string) {
    if (selected?.id === maskId) changeIntent();
    onChange({ items: settings.items.filter((mask) => mask.id !== maskId) });
  }

  const brush =
    active && drawing && photoId
      ? {
          size: drawing.tool === "brush" ? radius * 200 : undefined,
          onStart(point: Point, _aspect: number, subtract?: boolean) {
            const { action, tool } = drawing;
            if (action === "new" && settings.items.length >= maxMasks) return false;
            if (
              (action === "add" || action === "subtract") &&
              (!selected || selected.components.length >= maxMaskComponents)
            )
              return false;
            const previous = action === "replace" ? selected?.components[drawing.index] : undefined;
            if (action === "replace" && !previous) return false;
            const pointLimit = Math.min(
              maxMaskPoints,
              maxMaskTotalPoints -
                pointCount +
                (previous?.kind === "brush" ? previous.points.length : 0),
            );
            if (tool === "brush" && pointLimit < 1) return false;
            const operation =
              previous?.operation ??
              (action === "subtract" || (action === "add" && subtract) ? "subtract" : "add");
            const component: DrawingComponent =
              tool === "brush"
                ? { kind: tool, operation, points: [point], radius, feather: feather / 100 }
                : tool === "radial"
                  ? { kind: tool, operation, start: point, end: point, feather: feather / 100 }
                  : { kind: tool, operation, start: point, end: point };
            gesture.current = {
              photoId,
              maskId: selected?.id,
              intent: drawing,
              component,
              pointLimit,
            };
            overlayRef.current?.preview({
              component,
              action: drawing.action,
              index: drawing.action === "replace" ? drawing.index : undefined,
            });
            return true;
          },
          onMove(point: Point, aspect: number, final?: boolean) {
            const current = gesture.current;
            if (!current) return;
            const shape = current.component;
            if (shape.kind === "brush") {
              const last = shape.points[shape.points.length - 1];
              const distance = brushDistance(last, point, aspect);
              if (
                shape.points.length >= current.pointLimit ||
                !distance ||
                (!final && distance < shape.radius * 0.4)
              )
                return;
              shape.points.push(point);
            } else shape.end = point;
            if (!final && showOverlay) {
              const intent = current.intent;
              frames.schedule(() =>
                overlayRef.current?.preview({
                  component: shape,
                  action: intent.action,
                  index: intent.action === "replace" ? intent.index : undefined,
                }),
              );
            }
          },
          onEnd(cancel: boolean) {
            const current = gesture.current;
            resetGesture();
            if (!current || cancel || current.photoId !== photoId) return;
            const { component, intent } = current;
            if (
              component.kind !== "brush" &&
              Math.hypot(component.end.x - component.start.x, component.end.y - component.start.y) <
                0.004
            )
              return;
            if (intent.action === "new") {
              const id = newMask(component);
              setIntent(
                component.kind === "brush"
                  ? { tool: "brush", action: "add", maskId: id }
                  : undefined,
              );
              return;
            }
            const mask = settings.items.find((item) => item.id === current.maskId);
            if (!mask) return;
            const components = [...mask.components];
            if (intent.action === "replace") components[intent.index] = component;
            else components.push(component);
            update(mask.id, { components });
            if (intent.action === "replace" || component.kind !== "brush") setIntent(undefined);
          },
        }
      : undefined;

  let overlay: Pick<PhotoMask, "components" | "inverted"> | undefined;
  if (active && showOverlay) {
    if (fields.preview) {
      overlay = { components: [{ ...fields.preview, operation: "add" }], inverted: false };
    } else if (drawing?.action === "new") {
      overlay = emptyOverlay;
    } else if (selected?.enabled) {
      overlay = { components: selected.components, inverted: selected.inverted };
    }
  }
  const pointTool =
    active && fields.waiting?.type === "point" && !fields.working
      ? {
          onStart(point: Point) {
            fields.pick(point);
            return true;
          },
          onMove() {},
          onEnd() {},
        }
      : undefined;
  return {
    brush: pointTool ?? brush,
    overlay,
    overlayRef,
    panel: {
      settings,
      selected,
      fields,
      range,
      chooseRange,
      changeRange,
      requestField,
      intent: drawing,
      showOverlay,
      size,
      feather,
      pointCount,
      changeIntent,
      select,
      update,
      remove,
      setSize,
      setFeather,
      setShowOverlay,
    },
  };
}
