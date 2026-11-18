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
            「{photo.name}」将从项目文件夹中永久删除，相关编辑配置也会一并移除。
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
