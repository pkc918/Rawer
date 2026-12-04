import { useUiText } from "@/i18n/uiText";
import { FolderPlus, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function ImportEmptyState({
  onImport,
  isProject = false,
}: {
  onImport: () => void;
  isProject?: boolean;
}) {
  const translateUi = useUiText();
  return (
    <Card className="rounded-2xl border-dashed bg-muted/15 py-0 shadow-none">
      <CardContent className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <FolderPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />
        </div>
        <h2 className="text-base font-medium">
          {isProject ? translateUi("为这个项目添加照片") : translateUi("从一组照片开始")}
        </h2>
        <p className="mt-2 text-xs text-muted-foreground">
          {isProject
            ? translateUi("拖入照片会复制到当前项目文件夹，也可以一次选择多张")
            : translateUi("批量导入照片，创建你的第一个修图项目")}
        </p>
        <Button onClick={onImport} className="mt-5 h-8 rounded-[10px] px-3 text-xs">
          <ImagePlus aria-hidden="true" className="size-3.5" />
          {translateUi("导入照片")}
        </Button>
      </CardContent>
    </Card>
  );
}
