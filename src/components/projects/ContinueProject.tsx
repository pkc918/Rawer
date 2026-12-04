import { useUiText } from "@/i18n/uiText";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatProjectDate, type Project } from "@/features/projects/types";
import { FolderCover } from "@/components/projects/FolderCover";

export function ContinueProject({ project, onOpen }: { project: Project; onOpen: () => void }) {
  const translateUi = useUiText();
  const coverUrl = project.photos.find((photo) => photo.previewUrl)?.previewUrl;
  return (
    <Card className="relative overflow-hidden rounded-2xl border-0 bg-muted/45 py-0 shadow-none">
      {coverUrl && (
        <img
          src={coverUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/5 scale-125 object-cover opacity-20 blur-3xl [mask-image:linear-gradient(to_right,transparent,black)] dark:opacity-15"
        />
      )}
      <CardContent className="relative flex min-h-52 items-center justify-between gap-8 px-7 py-6 sm:px-8">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{translateUi("继续上次的创作")}</p>
          <h2 className="mt-3 truncate text-lg font-medium tracking-tight">{project.name}</h2>
          <p className="mt-2 text-xs text-muted-foreground">
            {translateUi("创建于 {{v1}}", [formatProjectDate(project.createdAt)])}
          </p>
          <Button
            onClick={onOpen}
            variant="outline"
            className="mt-5 h-8 gap-2 rounded-[10px] border-border/60 bg-background/70 px-3 text-xs shadow-none"
          >
            {translateUi("继续编辑")} <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
        <FolderCover
          coverUrl={coverUrl}
          className="hidden w-52 shrink-0 -rotate-6 sm:block lg:mr-12 lg:w-60"
        />
      </CardContent>
    </Card>
  );
}
