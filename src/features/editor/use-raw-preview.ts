import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ProjectPhoto } from "@/features/projects/types";
import { nativeRawPhoto, rawEngine, RawPreviewSession, type RawPreviewState } from "./raw-engine";
import {
  decodePreviewPixels,
  RawPreviewRenderer,
  type RawPreviewFrame,
} from "./raw-preview-renderer";

export function useRawPreview(
  photo: ProjectPhoto | undefined,
  original: boolean,
  interactive = false,
) {
  const [state, setState] = useState<RawPreviewState>();
  const [gpu, setGpu] = useState<{ assetId: string; renderer: RawPreviewRenderer }>();
  const [rendered, setRendered] = useState<{ assetId: string; frame: RawPreviewFrame }>();
  const session = useRef<{ assetId: string; preview: RawPreviewSession } | undefined>(undefined);
  const latestPhoto = useRef(photo);
  latestPhoto.current = photo;
  const enabled = nativeRawPhoto(photo);
  const assetId = enabled ? photo?.assetId : undefined;

  useEffect(() => {
    if (!assetId) return;
    setState({ assetId, busy: true });
    let cancelled = false;
    let renderer: RawPreviewRenderer | undefined;
    let fallback: RawPreviewSession | undefined;
    void (async () => {
      try {
        const info = await rawEngine.prepare(assetId);
        if (cancelled) return;
        try {
          const bytes = await rawEngine.pixels(assetId);
          if (cancelled) return;
          renderer = new RawPreviewRenderer(
            decodePreviewPixels(bytes),
            info.fragmentShader,
            info.whiteBalance,
          );
          setGpu({ assetId, renderer });
          setState({ assetId, info, busy: false });
        } catch {
          if (cancelled) return;
          // A WebGL-disabled machine retains the native preview/export path.
          fallback = new RawPreviewSession(assetId, setState);
          session.current = { assetId, preview: fallback };
          fallback.request(
            latestPhoto.current?.assetId === assetId ? latestPhoto.current.adjustments : undefined,
          );
          await fallback.start();
        }
      } catch (error) {
        if (!cancelled) setState({ assetId, busy: false, error: String(error) });
      }
    })();
    return () => {
      cancelled = true;
      renderer?.dispose();
      fallback?.dispose();
      if (session.current?.assetId === assetId) session.current.preview.dispose();
      session.current = undefined;
    };
  }, [assetId]);

  useLayoutEffect(() => {
    if (!gpu || gpu.assetId !== assetId || !gpu.renderer.available) return;
    try {
      setRendered({
        assetId,
        frame: gpu.renderer.render(original ? undefined : photo?.adjustments, {
          lensBlurInteractive: interactive,
          scale: state?.info ? state.info.previewWidth / state.info.width : 1,
        }),
      });
    } catch {
      if (!session.current && assetId) {
        const fallback = new RawPreviewSession(assetId, setState);
        session.current = { assetId, preview: fallback };
        fallback.request(original ? undefined : photo?.adjustments);
        void fallback.start();
      }
      gpu.renderer.dispose();
      setGpu(undefined);
    }
  }, [assetId, gpu, original, photo?.adjustments, state?.info, interactive]);

  useEffect(() => {
    if (session.current?.assetId === assetId)
      session.current?.preview.request(original ? undefined : photo?.adjustments);
  }, [assetId, original, photo?.adjustments]);

  const current = state?.assetId === assetId ? state : undefined;
  const frame =
    rendered &&
    gpu &&
    rendered.assetId === assetId &&
    gpu.assetId === assetId &&
    gpu.renderer.available &&
    gpu.renderer.ownsFrame(rendered.frame)
      ? rendered.frame
      : undefined;
  const baseline = current?.info ? rawEngine.baselineUrl(current.info) : undefined;
  const previewUrl = original ? baseline : (current?.url ?? baseline ?? photo?.previewUrl);
  return {
    enabled,
    ready: Boolean(current?.info && !current.error),
    busy: enabled && (current?.busy ?? true),
    error: current?.error,
    frame,
    whiteBalance: current?.info?.whiteBalance,
    info: current?.info,
    photo: photo && enabled ? { ...photo, previewUrl, previewKind: "developed" as const } : photo,
  };
}
