import { useEffect, useState } from "react";
import { HistogramGraph, type HistogramGraphProps } from "@/components/editor/HistogramGraph";
import {
  formatPhotoMetadata,
  formatCapturedAt,
  readPhotoMetadata,
  type PhotoMetadata,
} from "@/features/editor/photo-metadata";
import type { ProjectPhoto } from "@/features/projects/types";

export function PhotoHistogram({
  photo,
  compact = false,
  ...graphProps
}: { photo: ProjectPhoto; compact?: boolean } & HistogramGraphProps) {
  return (
    <section aria-label="照片直方图与拍摄信息" className="shrink-0 px-1 pt-1 pb-2">
      <HistogramGraph {...graphProps} />
      <PhotoInfo key={photo.id} photo={photo} compact={compact} />
    </section>
  );
}

function PhotoInfo({ photo, compact }: { photo: ProjectPhoto; compact: boolean }) {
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
    { label: "拍摄时间", value: formatCapturedAt(metadata.capturedAt) },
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
      {!compact && (
        <div className="border-t border-foreground/[0.06] pt-2.5">
          <p className="mb-2 text-[10px] font-medium text-muted-foreground">照片信息</p>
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
        </div>
      )}
    </div>
  );
}
