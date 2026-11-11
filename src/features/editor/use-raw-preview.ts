import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ProjectPhoto } from "@/features/projects/types";
import { nativeRawPhoto, type RawPreviewState } from "./raw-engine";
import { RawPreviewPool } from "./raw-preview-cache";

export function useRawPreview(
  photo: ProjectPhoto | undefined,
  original: boolean,
  interactive = false,
) {
  const [pool] = useState(() => new RawPreviewPool());
  const [state, setState] = useState<RawPreviewState>();
  const lifecycle = useRef(0);
  const enabled = nativeRawPhoto(photo);
  const assetId = enabled ? photo?.assetId : undefined;
  const entry = useMemo(() => (assetId ? pool.acquire(assetId) : undefined), [pool, assetId]);
  useEffect(() => {
    ++lifecycle.current;
    return () => {
      const revision = ++lifecycle.current;
      // StrictMode's immediate remount must not destroy an in-flight original.
      queueMicrotask(() => {
        if (lifecycle.current === revision) pool.dispose();
      });
    };
  }, [pool]);
  useLayoutEffect(() => {
    if (!entry) return;
    const unsubscribe = entry.subscribe(setState);
    void entry.start();
    return unsubscribe;
  }, [entry]);
  useLayoutEffect(
    () => entry?.request(original ? undefined : photo?.adjustments, interactive),
    [entry, original, photo?.adjustments, interactive],
  );
  const current = state?.assetId === assetId ? state : entry?.snapshot;
  const frame = current?.frame;
  const previewUrl = current?.url;
  const ready = Boolean(current?.info && !current.error && (frame || previewUrl));
  const busy = enabled && !current?.error && !ready;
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
    // The editor's first image must be developed with the restored edits.
    // Embedded previews remain available to the gallery and filmstrip only.
    photo: photo && enabled ? { ...photo, previewUrl, previewKind: "developed" as const } : photo,
  };
}
