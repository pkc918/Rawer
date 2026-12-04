import { useUiText } from "@/i18n/uiText";
import { useRef, useState, type MouseEvent } from "react";
import { ArrowLeft, ImagePlus, RefreshCw, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ImportEmptyState } from "@/components/projects/ImportEmptyState";
import { PhotoTile } from "@/components/projects/PhotoTile";
import { DeletePhotoDialog } from "@/components/projects/DeletePhotoDialog";
import { ProjectActionsMenu } from "@/components/projects/ProjectActionsMenu";
import { ProjectNameInput } from "@/components/projects/ProjectNameInput";
import { formatProjectDate, type Project, type ProjectPhoto } from "@/features/projects/types";

export function ProjectPage({
  project,
  onImport,
  onRefresh,
  onHome,
  onRename,
  onDelete,
  onDeletePhoto,
  selectedPhotoIds,
  onSelectionChange,
  onEdit,
}: {
  project: Project;
  onImport: () => void;
  onRefresh: () => void;
  onHome: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  onDeletePhoto: (photoId: string) => void;
  selectedPhotoIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onEdit: (photoIds?: string[], activePhotoId?: string) => void;
}) {
  const translateUi = useUiText();
  const [preview, setPreview] = useState<ProjectPhoto | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectPhoto | null>(null);
  const anchor = useRef<string | null>(null);
  const selected = selectedPhotoIds.filter((id) => project.photos.some((photo) => photo.id === id));

  function selectPhoto(id: string, event?: MouseEvent<HTMLButtonElement>) {
    if (event?.shiftKey && anchor.current) {
      const from = project.photos.findIndex((photo) => photo.id === anchor.current);
      const to = project.photos.findIndex((photo) => photo.id === id);
      if (from >= 0 && to >= 0) {
        onSelectionChange(
          project.photos.slice(Math.min(from, to), Math.max(from, to) + 1).map((photo) => photo.id),
        );
        return;
      }
    }
    if (!event || event.metaKey || event.ctrlKey)
      onSelectionChange(
        selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id],
      );
    else onSelectionChange([id]);
    anchor.current = id;
  }
  return (
    <PageLayout>
      <PageHeader
        title={
          isRenaming ? (
            <ProjectNameInput
              name={project.name}
              onSave={onRename}
              onFinish={() => setIsRenaming(false)}
              className="-ml-1.5 max-w-sm text-lg md:text-lg"
            />
          ) : (
            project.name
          )
        }
        description={translateUi("创建于 {{v1}} · 图片保存在本地项目文件夹", [
          formatProjectDate(project.createdAt),
        ])}
        actions={
          <>
            <Button
              variant="outline"
              onClick={onHome}
              className="h-9 gap-1.5 rounded-[10px] border-border/70 px-3 text-xs font-normal text-muted-foreground shadow-none"
            >
              <ArrowLeft aria-hidden="true" className="size-3.5" />
              {translateUi("全部项目")}
            </Button>
            <Button
              variant="outline"
              onClick={onImport}
              className="h-9 rounded-[10px] px-3.5 text-xs shadow-none"
            >
              <ImagePlus aria-hidden="true" className="size-3.5" />
              {translateUi("导入照片")}
            </Button>
            <IconTooltip label={translateUi("重新读取项目文件夹")}>
              <Button
                variant="outline"
                size="icon"
                aria-label={translateUi("重新读取项目文件夹")}
                onClick={onRefresh}
                className="size-9 rounded-[10px] shadow-none"
              >
                <RefreshCw aria-hidden="true" className="size-3.5" />
              </Button>
            </IconTooltip>
            <Button
              disabled={project.photos.length === 0}
              onClick={() => onEdit(selected.length ? selected : undefined)}
              className="h-9 rounded-[10px] px-3.5 text-xs"
            >
              <SlidersHorizontal aria-hidden="true" className="size-3.5" />
              {selected.length
                ? translateUi("编辑所选 · {{v1}}", [selected.length])
                : translateUi("编辑全部")}
            </Button>
            <ProjectActionsMenu
              projectName={project.name}
              onRename={() => setIsRenaming(true)}
              onDelete={onDelete}
            />
          </>
        }
      />
      {project.photos.length > 0 && (
        <div className="mb-4 flex h-8 items-center justify-between gap-3 text-[11px] text-muted-foreground">
          <span>
            {selected.length
              ? translateUi("已选择 {{v1}} 张", [selected.length])
              : translateUi("{{v1}} 张照片 · 双击进入编辑", [project.photos.length])}
          </span>
          <div className="flex items-center gap-1">
            {selected.length > 0 && (
              <IconTooltip label={translateUi("取消选择照片")}>
                <Button
                  variant="toolbar"
                  size="icon"
                  aria-label={translateUi("取消选择照片")}
                  className="size-6"
                  onClick={() => onSelectionChange([])}
                >
                  <X aria-hidden="true" className="size-3" />
                </Button>
              </IconTooltip>
            )}
            <Button
              variant="ghost"
              onClick={() => onSelectionChange(project.photos.map((photo) => photo.id))}
              className="h-7 rounded-[10px] px-2 text-[11px]"
            >
              {translateUi("全选")}
            </Button>
          </div>
        </div>
      )}
      {project.photos.length === 0 ? (
        <ImportEmptyState onImport={onImport} isProject />
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-7 lg:grid-cols-3 xl:grid-cols-4">
          {project.photos.map((photo) => (
            <PhotoTile
              key={photo.id}
              photo={photo}
              onPreview={() => setPreview(photo)}
              onDelete={() => setDeleteTarget(photo)}
              selected={selected.includes(photo.id)}
              onSelect={(event) => selectPhoto(photo.id, event)}
              onEdit={() => onEdit(undefined, photo.id)}
            />
          ))}
        </div>
      )}
      {deleteTarget && (
        <DeletePhotoDialog
          photo={deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            if (preview?.id === deleteTarget.id) setPreview(null);
            onDeletePhoto(deleteTarget.id);
            setDeleteTarget(null);
          }}
        />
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
            <DialogDescription className="sr-only">{translateUi("照片预览")}</DialogDescription>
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
