import { useState } from "react";
import { FileImage, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProjectPhoto } from "../types";

export function PhotoTile({
  photo,
  onPreview,
  onDelete,
}: {
  photo: ProjectPhoto;
  onPreview: () => void;
  onDelete: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const hasPreview = Boolean(photo.previewUrl) && !failed;
  const dot = photo.name.lastIndexOf(".");
  const extension = (dot > 0 && photo.name.slice(dot + 1).toUpperCase()) || "IMAGE";
  return (
    <div className="min-w-0">
      <div className="group/photo relative aspect-[4/3]">
        <button
          type="button"
          disabled={!hasPreview}
          onClick={onPreview}
          aria-label={`预览照片：${photo.name}`}
          className="relative flex size-full items-center justify-center overflow-hidden rounded-xl bg-muted/60 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {hasPreview ? (
            <img
              src={photo.previewUrl}
              alt={photo.name}
              loading="lazy"
              onError={() => setFailed(true)}
              className="size-full object-cover transition-transform duration-200 group-hover/photo:scale-[1.03] motion-reduce:transform-none"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <FileImage aria-hidden="true" className="size-7" strokeWidth={1.3} />
              <span className="text-[10px] tracking-wider">{extension}</span>
            </div>
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-medium tracking-widest text-white opacity-0 transition-opacity duration-200 group-hover/photo:opacity-100 group-focus-within/photo:opacity-100 motion-reduce:transition-none"
          >
            {extension}
          </span>
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`删除照片：${photo.name}`}
          onClick={onDelete}
          className="absolute top-2 right-2 size-7 rounded-[10px] bg-black/20 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-white/20 hover:text-white group-hover/photo:opacity-100 group-focus-within/photo:opacity-100 dark:hover:bg-white/20 [@media(hover:none)]:opacity-100"
        >
          <Trash2 aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
