import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { ProjectPhoto } from "@/features/projects/types";

export function DeletePhotoDialog({
  photo,
  onCancel,
  onConfirm,
}: {
  photo: ProjectPhoto;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent className="rounded-2xl data-[size=default]:sm:max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle>删除照片？</AlertDialogTitle>
          <AlertDialogDescription className="break-all">
            「{photo.name}」将从当前项目中移除。磁盘中的原始照片文件不会被删除。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-[10px]" onClick={onCancel}>
            取消
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="rounded-[10px]" onClick={onConfirm}>
            删除照片
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
