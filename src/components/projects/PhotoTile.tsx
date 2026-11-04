import { useState } from "react";
import { FileImage, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Checkbox } from "@/components/ui/checkbox";
import type { MouseEvent } from "react";
import { cn } from "@/lib/utils";
import type { ProjectPhoto } from "@/features/projects/types";

export function PhotoTile({
  photo,
  onPreview,
  onDelete,
  selected,
  onSelect,
  onEdit,
}: {
  photo: ProjectPhoto;
  onPreview: () => void;
  onDelete: () => void;
  selected: boolean;
  onSelect: (event?: MouseEvent<HTMLButtonElement>) => void;
  onEdit: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const hasPreview = Boolean(photo.previewUrl) && !failed;
  const dot = photo.name.lastIndexOf(".");
  const extension = (dot > 0 && photo.name.slice(dot + 1).toUpperCase()) || "IMAGE";
  return (
    <div className="min-w-0">
      <div className="group/photo @container relative aspect-[4/3]">
        <button
          type="button"
          onClick={onSelect}
          onDoubleClick={onEdit}
          onKeyDown={(event) => {
            if (event.key === " " && hasPreview) {
              event.preventDefault();
              onPreview();
            }
            if (event.key === "Enter") {
              event.preventDefault();
              onEdit();
            }
          }}
          aria-label={`选择照片：${photo.name}`}
          aria-pressed={selected}
          className={cn(
            "relative flex size-full items-center justify-center overflow-hidden rounded-xl bg-muted/60 outline-none focus-visible:ring-2 focus-visible:ring-ring",
            selected && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
          )}
        >
          {hasPreview ? (
            <img
              src={photo.previewUrl}
              alt={photo.name}
              loading="lazy"
              onError={() => setFailed(true)}
              className="size-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <FileImage aria-hidden="true" className="size-7" strokeWidth={1.3} />
              <span className="text-[10px] tracking-wider">{extension}</span>
            </div>
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 text-[clamp(2.25rem,22cqw,6rem)] font-semibold tracking-tight text-white opacity-0 transition-opacity duration-200 group-hover/photo:opacity-100 group-focus-within/photo:opacity-100 motion-reduce:transition-none"
          >
            {extension}
          </span>
        </button>
        <Checkbox
          checked={selected}
          onCheckedChange={() => onSelect()}
          aria-label={`勾选照片：${photo.name}`}
          className={cn(
            "absolute top-3 left-3 z-10 size-4 border-white/80 bg-black/20 opacity-0 shadow-sm transition-opacity group-hover/photo:opacity-100 group-focus-within/photo:opacity-100 data-[state=checked]:opacity-100 [@media(hover:none)]:opacity-100",
            selected && "opacity-100",
          )}
        />
        <IconTooltip label="删除照片" className="absolute top-2 right-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`删除照片：${photo.name}`}
            onClick={onDelete}
            className="size-7 rounded-[10px] bg-black/20 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-white/20 hover:text-white group-hover/photo:opacity-100 group-focus-within/photo:opacity-100 dark:hover:bg-white/20 [@media(hover:none)]:opacity-100"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </Button>
        </IconTooltip>
      </div>
    </div>
  );
}
