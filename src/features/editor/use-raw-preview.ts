import { useEffect, useRef, useState } from "react";
import type { ProjectPhoto } from "@/features/projects/types";
import { nativeRawPhoto, rawEngine, RawPreviewSession, type RawPreviewState } from "./raw-engine";

export function useRawPreview(photo: ProjectPhoto | undefined, original: boolean) {
  const [state, setState] = useState<RawPreviewState>();
  const session = useRef<RawPreviewSession | undefined>(undefined);
  const values = useRef(photo?.adjustments);
  values.current = photo?.adjustments;
  const enabled = nativeRawPhoto(photo);
  const assetId = enabled ? photo?.assetId : undefined;

  useEffect(() => {
    if (!assetId) return;
    const next = new RawPreviewSession(assetId, setState);
    session.current = next;
    next.request(values.current);
    void next.start();
    return () => {
      next.dispose();
      session.current = undefined;
    };
  }, [assetId]);

  useEffect(() => {
    session.current?.request(photo?.adjustments);
  }, [assetId, photo?.adjustments]);

  const current = state?.assetId === assetId ? state : undefined;
  const baseline = current?.info ? rawEngine.baselineUrl(current.info) : undefined;
  const previewUrl = original ? baseline : (current?.url ?? baseline);
  return {
    enabled,
    ready: Boolean(current?.info && !current.error),
    busy: enabled && (current?.busy ?? true),
    error: current?.error,
    warnings: current?.info?.warnings ?? [],
    photo: photo && enabled ? { ...photo, previewUrl, previewKind: "developed" as const } : photo,
  };
}
