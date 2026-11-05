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
  const filter =
    original || photo.isRaw ? "none" : previewFilter(photo.adjustments ?? defaultAdjustments);

  return (
    <section aria-label="照片直方图与拍摄信息" className="shrink-0 px-1 pt-1 pb-2">
      <h3 className="mb-2.5 text-xs leading-5 font-semibold">直方图</h3>
      <HistogramContent key={photo.id} source={photo.previewUrl} filter={filter} />
      <PhotoInfo key={photo.id} photo={photo} />
    </section>
  );
}

function PhotoInfo({ photo }: { photo: ProjectPhoto }) {
  const source = photo.file ?? photo.previewUrl;
  const [result, setResult] = useState<{ source: typeof source; metadata: PhotoMetadata }>();

  useEffect(() => {
    if (!source || photo.metadata !== undefined) return;
    let cancelled = false;
    void readPhotoMetadata(source).then((metadata) => {
      if (!cancelled) setResult({ source, metadata });
    });
    return () => {
      cancelled = true;
    };
  }, [source, photo.metadata]);

  const metadata =
    photo.metadata ?? (result?.source === source ? result?.metadata : undefined) ?? {};
  const camera = [metadata.make, metadata.model].filter(Boolean).join(" ");
  const details = [
    { label: "相机", value: camera || "—" },
    { label: "镜头", value: metadata.lensModel || "—" },
    {
      label: "尺寸",
      value: metadata.width && metadata.height ? `${metadata.width} × ${metadata.height}` : "—",
    },
    { label: "拍摄时间", value: metadata.capturedAt || "—" },
    ...(metadata.bitDepth ? [{ label: "位深", value: `${metadata.bitDepth} bit` }] : []),
  ];

  return (
    <div className="mt-2.5 space-y-2.5">
      <dl
        aria-label="拍摄参数"
        className="flex items-center justify-between gap-2 text-[11px] leading-5 whitespace-nowrap text-muted-foreground tabular-nums"
      >
        {formatPhotoMetadata(metadata).map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="sr-only">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-foreground/[0.06] pt-2.5">
        <p className="mb-2 text-[10px] font-medium text-muted-foreground">原图信息 · 只读</p>
        <dl
          aria-label="照片信息"
          className="space-y-1.5 text-[10px] leading-4 text-muted-foreground"
        >
          {details.map(({ label, value }) => (
            <div key={label} className="flex min-w-0 items-start justify-between gap-3">
              <dt className="shrink-0">{label}</dt>
              <dd className="min-w-0 truncate text-right" title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {photo.metadataStatus === "unavailable" && (
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
            这张照片的部分信息暂时无法读取。
          </p>
        )}
        {photo.previewKind === "embedded" && (
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
            当前显示相机内嵌预览
          </p>
        )}
        {photo.previewKind === "developed" && (
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">RAW 显影预览</p>
        )}
      </div>
    </div>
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
        setFailed(false);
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
