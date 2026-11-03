import { useState } from "react";
import { FileImage } from "lucide-react";
import type { ProjectPhoto } from "../types";

export function PhotoTile({ photo, onPreview }: { photo: ProjectPhoto; onPreview: () => void }) {
  const [failed, setFailed] = useState(false);
  const hasPreview = Boolean(photo.previewUrl) && !failed;
  const extension = photo.name.split(".").pop()?.toUpperCase();
  return (
    <div className="min-w-0">
      <button
        type="button"
        disabled={!hasPreview}
        onClick={onPreview}
        aria-label={`预览照片：${photo.name}`}
        className="group flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-muted/60 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {hasPreview ? (
          <img
            src={photo.previewUrl}
            alt={photo.name}
            loading="lazy"
            onError={() => setFailed(true)}
            className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03] motion-reduce:transform-none"
          />
        ) : (
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <FileImage aria-hidden="true" className="size-7" strokeWidth={1.3} />
            <span className="text-[10px] tracking-wider">{extension || "IMAGE"}</span>
          </div>
        )}
      </button>
      <p className="mt-2.5 truncate px-0.5 text-xs text-muted-foreground" title={photo.name}>
        {photo.name}
      </p>
    </div>
  );
}
