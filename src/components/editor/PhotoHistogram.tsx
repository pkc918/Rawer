import { useEffect, useState } from "react";
import { defaultAdjustments, previewFilter } from "@/features/editor/editor-state";
import { calculateHistogram, histogramPaths } from "@/features/editor/histogram";
import {
  formatPhotoMetadata,
  readPhotoMetadata,
  type PhotoMetadata,
} from "@/features/editor/photo-metadata";
import type { ProjectPhoto } from "@/features/projects/types";

type Paths = ReturnType<typeof histogramPaths>;

export function PhotoHistogram({ photo, original }: { photo: ProjectPhoto; original: boolean }) {
  const filter = original ? "none" : previewFilter(photo.adjustments ?? defaultAdjustments);

  return (
    <section aria-label="照片直方图与拍摄信息" className="shrink-0 border-b border-border/60 p-3.5">
      <HistogramContent
        key={`${photo.id}:${photo.previewUrl}:${filter}`}
        source={photo.previewUrl}
        filter={filter}
      />
      <PhotoInfo key={photo.id} photo={photo} />
    </section>
  );
}

function PhotoInfo({ photo }: { photo: ProjectPhoto }) {
  const source = photo.file ?? photo.previewUrl;
  const [result, setResult] = useState<{ source: typeof source; metadata: PhotoMetadata }>();

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    void readPhotoMetadata(source).then((metadata) => {
      if (!cancelled) setResult({ source, metadata });
    });
    return () => {
      cancelled = true;
    };
  }, [source]);

  const metadata = result?.source === source ? (result?.metadata ?? {}) : {};
  // Temporary sample values make the information row visible while reviewing the layout.
  const previewMetadata: PhotoMetadata = {
    iso: metadata.iso ?? 100,
    focalLength: metadata.focalLength ?? 35,
    lensRange: metadata.lensRange ?? [24, 105],
    aperture: metadata.aperture ?? 2.8,
    exposureTime: metadata.exposureTime ?? 1 / 250,
  };

  return (
    <dl
      aria-label="拍摄参数"
      className="mt-2.5 flex items-center justify-between gap-2 text-[11px] leading-5 whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {formatPhotoMetadata(previewMetadata).map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="sr-only">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function HistogramContent({ source, filter }: { source?: string; filter: string }) {
  const [paths, setPaths] = useState<Paths>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (cancelled) return;
      try {
        // A bounded preview keeps analysis cheap even for large imported photos.
        const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("无法读取照片像素");
        context.filter = filter;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        setPaths(histogramPaths(calculateHistogram(pixels.data)));
      } catch {
        setFailed(true);
      }
    };
    image.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    image.src = source;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [source, filter]);

  const status = !source || failed ? "这张照片暂无直方图" : "正在分析照片…";

  return (
    <div className="relative overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-white/5 ring-inset">
      <svg
        viewBox="0 0 255 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={paths ? "RGB 叠加直方图，横轴从左到右表示暗部到亮部，纵轴表示像素数量" : status}
        className="block h-32 w-full"
      >
        <g stroke="white" strokeOpacity="0.07" strokeWidth="1" vectorEffect="non-scaling-stroke">
          {[63.75, 127.5, 191.25].map((x) => (
            <line key={x} x1={x} x2={x} y1="0" y2="100" />
          ))}
          {[25, 50, 75].map((y) => (
            <line key={y} x1="0" x2="255" y1={y} y2={y} />
          ))}
        </g>
        {paths && (
          <>
            <path d={paths.luminance} fill="#a1a1aa" fillOpacity="0.35" />
            <g className="isolate">
              {(
                [
                  ["red", "#f87171"],
                  ["green", "#4ade80"],
                  ["blue", "#60a5fa"],
                ] as const
              ).map(([channel, color]) => (
                <path
                  key={channel}
                  d={paths[channel]}
                  fill={color}
                  fillOpacity="0.55"
                  stroke={color}
                  strokeOpacity="0.9"
                  strokeWidth="0.8"
                  vectorEffect="non-scaling-stroke"
                  className="mix-blend-screen"
                />
              ))}
            </g>
          </>
        )}
      </svg>
      {!paths && (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center text-[11px] text-zinc-400"
        >
          {status}
        </div>
      )}
    </div>
  );
}
