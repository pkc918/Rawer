import { useState } from "react";
import { ArrowLeft, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ImportEmptyState } from "./components/ImportEmptyState";
import { PhotoTile } from "./components/PhotoTile";
import { formatProjectDate, type Project, type ProjectPhoto } from "./types";

export function ProjectPage({
  project,
  onImport,
  onHome,
}: {
  project: Project;
  onImport: () => void;
  onHome: () => void;
}) {
  const [preview, setPreview] = useState<ProjectPhoto | null>(null);
  return (
    <PageLayout>
      <PageHeader
        title={project.name}
        description={<>创建于 {formatProjectDate(project.createdAt)}</>}
        actions={
          <>
            <Button
              variant="outline"
              onClick={onHome}
              className="h-9 gap-1.5 rounded-[10px] border-border/70 px-3 text-xs font-normal text-muted-foreground shadow-none"
            >
              <ArrowLeft aria-hidden="true" className="size-3.5" />
              全部项目
            </Button>
            <Button onClick={onImport} className="h-9 rounded-[10px] px-3.5 text-xs">
              <ImagePlus aria-hidden="true" className="size-3.5" />
              导入照片
            </Button>
          </>
        }
      />
      {project.photos.length === 0 ? (
        <ImportEmptyState onImport={onImport} isProject />
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-7 lg:grid-cols-3 xl:grid-cols-4">
          {project.photos.map((photo) => (
            <PhotoTile key={photo.id} photo={photo} onPreview={() => setPreview(photo)} />
          ))}
        </div>
      )}
      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        <DialogContent className="rounded-2xl p-4 sm:max-w-4xl">
          <DialogHeader className="pr-6">
            <DialogTitle className="truncate text-sm">{preview?.name}</DialogTitle>
            <DialogDescription className="sr-only">照片预览</DialogDescription>
          </DialogHeader>
          {preview?.previewUrl && (
            <img
              src={preview.previewUrl}
              alt={preview.name}
              className="max-h-[70svh] w-full rounded-lg object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
