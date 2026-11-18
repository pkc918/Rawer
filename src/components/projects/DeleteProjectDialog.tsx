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
import type { Project } from "@/features/projects/types";

export function DeleteProjectDialog({
  project,
  onCancel,
  onConfirm,
}: {
  project: Project;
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
          <AlertDialogTitle>删除项目？</AlertDialogTitle>
          <AlertDialogDescription>
            「{project.name}」的项目文件夹及其中的照片将被永久删除，此操作无法撤销。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-[10px]" onClick={onCancel}>
            取消
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="rounded-[10px]" onClick={onConfirm}>
            删除项目
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
