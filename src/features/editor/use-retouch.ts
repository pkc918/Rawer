import { useEffect, useRef, useState } from "react";
import type { Point } from "./canvas-viewport";
import {
  brushDistance,
  defaultRetouchWorkspace,
  maxRetouchPoints,
  maxRetouchStrokes,
  retouchRadius,
  type RetouchSettings,
  type RetouchStroke,
  type RetouchWorkspace,
} from "./retouch";
import { detectDust } from "./retouch-dust";

function automaticSample(point: Point, radius: number, aspect: number) {
  const dx = (radius * 2.5) / Math.max(1, aspect);
  return { x: point.x + (point.x < 0.5 ? dx : -dx), y: point.y };
}

export function useRetouch({
  photoId,
  active,
  settings,
  blemishes,
  pixels,
  onChange,
}: {
  photoId?: string;
  active: boolean;
  settings?: RetouchSettings;
  blemishes?: RetouchSettings;
  pixels?: ImageData;
  onChange: (component: "retouch" | "blemishes", settings: RetouchSettings) => void;
}) {
  const [workspace, setWorkspace] = useState(defaultRetouchWorkspace);
  const [sample, setSample] = useState<{ photoId: string; point: Point }>();
  const [draft, setDraft] = useState<RetouchStroke>();
  const [hover, setHover] = useState<RetouchStroke>();
  const [dustStatus, setDustStatus] = useState<{ photoId: string; result: string }>();
  const gesture = useRef<RetouchStroke | undefined>(undefined);
  const samplePoint = sample?.photoId === photoId ? sample?.point : undefined;
  const visibleSpotPixels = active && workspace.visualizeSpots ? pixels : undefined;
  const radius = retouchRadius(workspace.size);

  function resetGesture() {
    gesture.current = undefined;
    setDraft(undefined);
    setHover(undefined);
  }

  useEffect(() => {
    resetGesture();
    setDustStatus(undefined);
  }, [active, photoId]);

  function onWorkspaceChange(patch: Partial<RetouchWorkspace>) {
    if (patch.mode) resetGesture();
    setWorkspace((previous) => ({ ...previous, ...patch }));
  }

  function onDetectDust() {
    if (!active || !photoId || !pixels || !blemishes) return;
    const detected = detectDust(pixels);
    const aspect = pixels.width / pixels.height;
    const additions = detected
      .filter((candidate) =>
        blemishes.strokes.every(
          (stroke) =>
            brushDistance(candidate.points[0], stroke.points[0], aspect) > stroke.radius * 2,
        ),
      )
      .slice(0, maxRetouchStrokes - blemishes.strokes.length);
    setDustStatus({
      photoId,
      result: additions.length ? `已处理 ${additions.length} 处污点` : "未找到新的污点",
    });
    if (additions.length)
      onChange("blemishes", { enabled: true, strokes: [...blemishes.strokes, ...additions] });
  }

  const brush =
    active && settings && photoId
      ? {
          size: radius * 200,
          onStart(point: Point, aspect: number, sampleOnly?: boolean) {
            if (workspace.mode !== "remove" && sampleOnly) {
              setSample({ photoId, point });
              return false;
            }
            if (!settings.enabled || settings.strokes.length >= maxRetouchStrokes) return false;
            const from =
              workspace.mode === "remove"
                ? undefined
                : (samplePoint ?? automaticSample(point, radius, aspect));
            const stroke: RetouchStroke = {
              mode: workspace.mode,
              points: [point],
              radius,
              feather: workspace.mode === "remove" ? 0.35 : workspace.feather / 100,
              opacity: workspace.mode === "remove" ? 1 : workspace.opacity / 100,
              ...(from ? { offset: { x: from.x - point.x, y: from.y - point.y } } : {}),
            };
            gesture.current = stroke;
            setDraft(stroke);
            return true;
          },
          onMove(point: Point, aspect: number, final?: boolean) {
            const stroke = gesture.current;
            if (!stroke || stroke.points.length >= maxRetouchPoints) return;
            const distance = brushDistance(stroke.points[stroke.points.length - 1], point, aspect);
            if (distance > 0 && (final || distance >= stroke.radius * 0.4)) {
              const next = { ...stroke, points: [...stroke.points, point] };
              gesture.current = next;
              setDraft(next);
            }
          },
          onEnd(cancel: boolean) {
            const stroke = gesture.current;
            resetGesture();
            if (!cancel && stroke && stroke.opacity > 0)
              onChange("retouch", { ...settings, strokes: [...settings.strokes, stroke] });
          },
          onHover: workspace.showOverlay
            ? (point: Point | undefined, aspect: number) => {
                const operations = [...(blemishes?.strokes ?? []), ...settings.strokes];
                setHover(
                  point
                    ? operations
                        .reverse()
                        .find((stroke) =>
                          stroke.points.some(
                            (p) => brushDistance(p, point, aspect) <= stroke.radius,
                          ),
                        )
                    : undefined,
                );
              }
            : undefined,
        }
      : undefined;

  return {
    brush,
    overlay: active ? (draft ?? (workspace.showOverlay ? hover : undefined)) : undefined,
    spotView: visibleSpotPixels
      ? { pixels: visibleSpotPixels, threshold: workspace.threshold }
      : undefined,
    panel: {
      workspace,
      samplingReady: Boolean(samplePoint),
      canVisualize: Boolean(pixels),
      onWorkspaceChange,
      onDetectDust: pixels ? onDetectDust : undefined,
      dustStatus: dustStatus?.photoId === photoId ? dustStatus?.result : undefined,
      onSettingsChange(component: "retouch" | "blemishes", values: RetouchSettings) {
        setDustStatus(undefined);
        onChange(component, values);
      },
    },
  };
}
