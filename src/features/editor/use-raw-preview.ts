import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ProjectPhoto } from "@/features/projects/types";
import { nativeRawPhoto, rawEngine, RawPreviewSession, type RawPreviewState } from "./raw-engine";
import {
  decodePreviewPixels,
  RawPreviewRenderer,
  type RawPreviewFrame,
} from "./raw-preview-renderer";
import { SystemRawPreviewSession } from "./system-raw-session";

export function useRawPreview(
  photo: ProjectPhoto | undefined,
  original: boolean,
  interactive = false,
) {
  const [state, setState] = useState<RawPreviewState>();
  const [gpu, setGpu] = useState<{ assetId: string; renderer: RawPreviewRenderer }>();
  const [rendered, setRendered] = useState<{ assetId: string; frame: RawPreviewFrame }>();
  const session = useRef<{ assetId: string; preview: RawPreviewSession } | undefined>(undefined);
  const systemSession = useRef<{ assetId: string; preview: SystemRawPreviewSession } | undefined>(
    undefined,
  );
  const latestPhoto = useRef(photo);
  latestPhoto.current = photo;
  const latestOriginal = useRef(original);
  latestOriginal.current = original;
  const enabled = nativeRawPhoto(photo);
  const assetId = enabled ? photo?.assetId : undefined;

  useEffect(() => {
    if (!assetId) return;
    setState({ assetId, busy: true, stage: "decode" });
    let cancelled = false;
    let renderer: RawPreviewRenderer | undefined;
    let fallback: RawPreviewSession | undefined;
    let system: SystemRawPreviewSession | undefined;
    void (async () => {
      try {
        const info = await rawEngine.prepare(assetId);
        if (cancelled) return;
        setState({ assetId, info, busy: true, stage: "transfer" });
        if (info.systemRendered) {
          system = new SystemRawPreviewSession(assetId, info, setState);
          systemSession.current = { assetId, preview: system };
          system.start(latestOriginal.current ? undefined : latestPhoto.current?.adjustments);
          return;
        }
        try {
          const bytes = await rawEngine.pixels(assetId);
          if (cancelled) return;
          setState({ assetId, info, busy: true, stage: "render" });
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
            !latestOriginal.current && latestPhoto.current?.assetId === assetId
              ? latestPhoto.current.adjustments
              : undefined,
          );
          await fallback.start(info);
        }
      } catch (error) {
        if (!cancelled) setState({ assetId, busy: false, error: String(error) });
      }
    })();
    return () => {
      cancelled = true;
      renderer?.dispose();
      fallback?.dispose();
      system?.dispose();
      if (systemSession.current?.assetId === assetId) systemSession.current = undefined;
      if (session.current?.assetId === assetId) session.current.preview.dispose();
      session.current = undefined;
    };
  }, [assetId]);

  useLayoutEffect(() => {
    const system = systemSession.current;
    if (system && system.assetId === assetId) {
      system.preview.request(original ? undefined : photo?.adjustments, interactive);
      return;
    }
    if (!gpu || gpu.assetId !== assetId || !gpu.renderer.available) return;
    try {
      setRendered({
        assetId,
        frame: gpu.renderer.render(original ? undefined : photo?.adjustments, {
          lensBlurInteractive: interactive,
          scale: 1,
        }),
      });
    } catch {
      if (!session.current && assetId) {
        const fallback = new RawPreviewSession(assetId, setState);
        session.current = { assetId, preview: fallback };
        fallback.request(original ? undefined : photo?.adjustments);
        void fallback.start(state?.info);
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
  const legacyFrame =
    rendered &&
    gpu &&
    rendered.assetId === assetId &&
    gpu.assetId === assetId &&
    gpu.renderer.available &&
    gpu.renderer.ownsFrame(rendered.frame)
      ? rendered.frame
      : undefined;
  const frame = current?.info?.systemRendered ? current.frame : legacyFrame;
  // Embedded JPEGs belong to the library, never to the editable canvas.
  const previewUrl = current?.url;
  const ready = Boolean(current?.info && !current.error && (frame || previewUrl));
  const busy = enabled && !current?.error && (Boolean(current?.busy) || !ready);
  const loadingMessage = busy
    ? {
        decode: "正在读取 RAW 原片…",
        transfer: "正在载入原尺寸图像…",
        render: "正在显影原尺寸图像…",
      }[current?.stage ?? "decode"]
    : undefined;
  return {
    enabled,
    ready,
    busy,
    loadingMessage,
    error: current?.error,
    frame,
    whiteBalance: current?.info?.whiteBalance,
    info: current?.info,
    photo: photo && enabled ? { ...photo, previewUrl, previewKind: "developed" as const } : photo,
  };
}
