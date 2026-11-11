import { useEffect, useRef, useState } from "react";
import type { RawPreviewFrame } from "./raw-preview-renderer";

/** Publish completed, bounded thumbnails only; retain old pixels while work waits. */
export function useThumbnailFrames(key: string, frame?: RawPreviewFrame) {
  const cache = useRef(new Map<string, RawPreviewFrame>());
  const [snapshots, setSnapshots] = useState<ReadonlyMap<string, RawPreviewFrame>>(() => new Map());
  const latest = useRef({ key, frame });
  latest.current = { key, frame };
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const animation = useRef<number>(undefined);
  const lastDraw = useRef(0);
  const staging = useRef<HTMLCanvasElement>(undefined);
  useEffect(() => {
    if (!frame || timer.current !== undefined || animation.current !== undefined) return;
    timer.current = setTimeout(
      () => {
        timer.current = undefined;
        animation.current = requestAnimationFrame(() => {
          animation.current = undefined;
          const { key, frame } = latest.current;
          if (!frame) return;
          try {
            const source = frame.canvas;
            const scale = Math.min(1, 320 / Math.max(source.width, source.height));
            const width = Math.max(1, Math.round(source.width * scale));
            const height = Math.max(1, Math.round(source.height * scale));
            const next = (staging.current ??= document.createElement("canvas"));
            if (next.width !== width) next.width = width;
            if (next.height !== height) next.height = height;
            const context = next.getContext("2d");
            if (!context) return;
            context.clearRect(0, 0, width, height);
            context.drawImage(source, 0, 0, width, height);
            const canvas = cache.current.get(key)?.canvas ?? document.createElement("canvas");
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            const target = canvas.getContext("2d");
            if (!target) return;
            target.globalCompositeOperation = "copy";
            target.drawImage(next, 0, 0);
            cache.current.delete(key);
            cache.current.set(key, { canvas, revision: frame.revision });
            while (cache.current.size > 64)
              cache.current.delete(cache.current.keys().next().value!);
            lastDraw.current = performance.now();
            setSnapshots(new Map(cache.current));
          } catch {
            /* Keep the previous thumbnail if a GPU frame becomes unreadable. */
          }
        });
      },
      Math.max(0, 100 - (performance.now() - lastDraw.current)),
    );
  }, [key, frame]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      timer.current = undefined;
      if (animation.current !== undefined) cancelAnimationFrame(animation.current);
      animation.current = undefined;
    },
    [],
  );
  return snapshots;
}
