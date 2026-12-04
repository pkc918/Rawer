import { useUiText } from "@/i18n/uiText";
import { useState } from "react";
import { ArrowRight, FolderOpen, ImagePlus, Images, Upload } from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { visibleProjects, type Project } from "@/features/projects/types";

export function EditorStartPage({
  projects,
  localPhotoCount,
  importing,
  onUpload,
  onOpenProject,
  onResumeLocal,
}: {
  projects: Project[];
  localPhotoCount: number;
  importing: boolean;
  onUpload: () => void;
  onOpenProject: (id: string) => void;
  onResumeLocal: () => void;
}) {
  const translateUi = useUiText();
  const [chooseOpen, setChooseOpen] = useState(false);

  return (
    <PageLayout>
      <PageHeader
        title={translateUi("编辑照片")}
        description={translateUi("从本地图片开始，或继续编辑项目中的照片。")}
      />
      <div className="mx-auto flex w-full max-w-4xl flex-col py-8 lg:py-16">
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-medium tracking-tight">
            {translateUi("让每张照片，更接近你的想象")}
          </h2>
          <p className="mt-3 text-sm text-muted-foreground">
            {translateUi("选择照片来源，开始你的创作。")}
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <Card className="rounded-2xl border-dashed bg-muted/15 py-0 shadow-none">
            <CardContent className="flex h-full flex-col items-center p-8 text-center lg:p-10">
              <div className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-primary/8 text-foreground">
                <Upload aria-hidden="true" className="size-6" strokeWidth={1.5} />
              </div>
              <h3 className="text-lg font-medium">{translateUi("上传本地图片")}</h3>
              <p className="mt-2 text-xs leading-6 text-muted-foreground">
                {translateUi("直接打开电脑中的照片，无需创建项目。")}
                <br />
                {translateUi("支持一次选择多张，也可以拖入此页面。")}
              </p>
              <Button
                disabled={importing}
                onClick={onUpload}
                className="mt-6 rounded-[10px] text-xs"
              >
                <ImagePlus aria-hidden="true" className="size-4" />
                {importing ? translateUi("正在打开照片…") : translateUi("选择本地图片")}
              </Button>
            </CardContent>
          </Card>
          <Card className="rounded-2xl bg-muted/10 py-0 shadow-none">
            <CardContent className="flex h-full flex-col items-center p-8 text-center lg:p-10">
              <div className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                <FolderOpen aria-hidden="true" className="size-6" strokeWidth={1.5} />
              </div>
              <h3 className="text-lg font-medium">{translateUi("从项目中选择")}</h3>
              <p className="mt-2 text-xs leading-6 text-muted-foreground">
                {translateUi("打开已有项目，继续处理其中的照片。")}
                <br />
                {translateUi("保留项目中的照片和编辑进度。")}
              </p>
              <Button
                variant="outline"
                onClick={() => setChooseOpen(true)}
                className="mt-6 rounded-[10px] text-xs"
              >
                <FolderOpen aria-hidden="true" className="size-4" />
                {translateUi("选择项目")}
              </Button>
            </CardContent>
          </Card>
        </div>
        {localPhotoCount > 0 && (
          <Button
            variant="ghost"
            onClick={onResumeLocal}
            className="mx-auto mt-6 text-xs text-muted-foreground"
          >
            <Images aria-hidden="true" className="size-4" />
            {translateUi("继续编辑本地照片 · {{v1}} 张", [localPhotoCount])}
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Button>
        )}
      </div>
      <Dialog open={chooseOpen} onOpenChange={setChooseOpen}>
        <DialogContent className="gap-5 rounded-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{translateUi("选择要编辑的项目")}</DialogTitle>
            <DialogDescription>{translateUi("选择项目后，直接进入照片编辑器。")}</DialogDescription>
          </DialogHeader>
          {projects.length ? (
            <ScrollArea className="min-h-0 [&_[data-slot=scroll-area-viewport]]:max-h-[60svh]">
              <div className="flex flex-col gap-2 p-1">
                {visibleProjects(projects, "", "updated").map((project) => {
                  const cover = project.photos.find((photo) => photo.previewUrl)?.previewUrl;
                  return (
                    <button
                      key={project.id}
                      type="button"
                      disabled={!project.photos.length}
                      onClick={() => {
                        setChooseOpen(false);
                        onOpenProject(project.id);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45"
                    >
                      <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                        {cover ? (
                          <img src={cover} alt="" className="size-full object-cover" />
                        ) : (
                          <FolderOpen aria-hidden="true" className="size-5 text-muted-foreground" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{project.name}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {project.photos.length
                            ? translateUi("{{v1}} 张照片", [project.photos.length])
                            : translateUi("暂无可编辑的照片")}
                        </span>
                      </span>
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                    </button>
                  );
                })}
              </div>
            </ScrollArea>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {translateUi("还没有项目，可以先上传本地图片开始编辑。")}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
