import { useEffect, useRef, useState } from "react";
import { previewFilter, defaultAdjustments } from "./editor-state";
import { analyzePixels, type PhotoAnalysis } from "./photo-analysis";
import type { RawPreviewFrame } from "./raw-preview-renderer";
import type { ProjectPhoto } from "@/features/projects/types";
export type { PhotoAnalysis } from "./photo-analysis";

/** Bounded background analysis; one job in flight, at most ten captures per second. */
export function usePhotoAnalysis(
  photo?: ProjectPhoto,
  frame?: RawPreviewFrame,
  original = false,
  paused = false,
) {
  const source = photo?.previewUrl;
  const photoId = photo?.id;
  const key = `${photoId}:${photo?.assetId}:${source}`;
  const filter =
    frame || original || photo?.isRaw
      ? "none"
      : previewFilter(photo?.adjustments ?? defaultAdjustments);
  const [result, setResult] = useState<{ key: string; analysis: PhotoAnalysis }>();
  const [bitmap, setBitmap] = useState<{ key: string; image: HTMLImageElement }>();
  const latest = useRef({ key, frame, bitmap, filter, paused });
  latest.current = { key, frame, bitmap, filter, paused };
  const state = useRef({
    busy: false,
    dirty: false,
    disposed: false,
    last: 0,
    failedWorker: false,
    epoch: 0,
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const worker = useRef<Worker>(undefined);
  const canvas = useRef<HTMLCanvasElement>(undefined);
  const run = useRef<() => void>(() => {});
  const schedule = () => {
    const s = state.current;
    if (s.disposed || s.busy || timer.current !== undefined || latest.current.paused) return;
    timer.current = setTimeout(
      () => {
        timer.current = undefined;
        run.current();
      },
      Math.max(0, 100 - (performance.now() - s.last)),
    );
  };
  run.current = () => {
    const job = latest.current;
    const image = job.frame?.canvas ?? (job.bitmap?.key === job.key ? job.bitmap.image : undefined);
    const s = state.current;
    const epoch = s.epoch;
    if (!image || job.paused || s.disposed) return;
    const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
    const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
    if (!width || !height) return;
    const scale = Math.min(1, 512 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale)),
      h = Math.max(1, Math.round(height * scale));
    s.dirty = false;
    s.busy = true;
    s.last = performance.now();
    const fallback = () => {
      const c = (canvas.current ??= document.createElement("canvas"));
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
      const context = c.getContext("2d", { willReadFrequently: true })!;
      context.clearRect(0, 0, w, h);
      context.filter = job.filter;
      context.drawImage(image, 0, 0, w, h);
      return analyzePixels(context.getImageData(0, 0, w, h));
    };
    void (async () => {
      try {
        let analysis: PhotoAnalysis;
        if (
          !s.failedWorker &&
          typeof Worker !== "undefined" &&
          typeof OffscreenCanvas !== "undefined" &&
          typeof createImageBitmap !== "undefined"
        ) {
          try {
            const imageBitmap = await createImageBitmap(image, {
              resizeWidth: w,
              resizeHeight: h,
              resizeQuality: "low",
            });
            if (s.disposed || s.epoch !== epoch || latest.current.key !== job.key) {
              imageBitmap.close();
              return;
            }
            try {
              worker.current ??= new Worker(
                new URL("./photo-analysis.worker.ts", import.meta.url),
                { type: "module" },
              );
            } catch (error) {
              imageBitmap.close();
              throw error;
            }
            analysis = await new Promise<PhotoAnalysis>((resolve, reject) => {
              const current = worker.current!;
              current.onmessage = ({
                data,
              }: MessageEvent<{ result?: PhotoAnalysis; error?: string }>) =>
                data.result ? resolve(data.result) : reject(new Error(data.error));
              current.onerror = () => reject(new Error("Analysis worker failed"));
              current.onmessageerror = () =>
                reject(new Error("Analysis result could not be transferred"));
              try {
                current.postMessage({ bitmap: imageBitmap, filter: job.filter }, [imageBitmap]);
              } catch (error) {
                imageBitmap.close();
                reject(error);
              }
            });
          } catch {
            if (s.disposed || s.epoch !== epoch) return;
            worker.current?.terminate();
            worker.current = undefined;
            s.failedWorker = true;
            if (s.disposed || s.epoch !== epoch || latest.current.key !== job.key) return;
            analysis = fallback();
          }
        } else analysis = fallback();
        if (
          !s.disposed &&
          s.epoch === epoch &&
          latest.current.key === job.key &&
          !latest.current.paused
        )
          setResult({ key: job.key, analysis });
      } catch {
        /* Retain the previous graph while a source is temporarily unreadable. */
      } finally {
        if (s.epoch === epoch) {
          s.busy = false;
          if (s.dirty) schedule();
        }
      }
    })();
  };
  useEffect(() => {
    const s = state.current;
    s.disposed = false;
    return () => {
      s.disposed = true;
      s.epoch++;
      s.busy = false;
      clearTimeout(timer.current);
      timer.current = undefined;
      worker.current?.terminate();
      worker.current = undefined;
    };
  }, []);
  const bitmapSource = frame ? undefined : source;
  useEffect(() => {
    if (!bitmapSource) return;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!cancelled) setBitmap({ key, image });
    };
    image.src = bitmapSource;
    return () => {
      cancelled = true;
      image.onload = null;
    };
  }, [key, bitmapSource]);
  useEffect(() => {
    state.current.dirty = true;
    schedule();
  }, [key, frame, filter, bitmap, paused]);
  return { analysis: (source || frame) && result?.key === key ? result.analysis : undefined };
}
