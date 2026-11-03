import { Card, CardContent } from "@/components/ui/card";
import { formatProjectDate, type Project } from "../types";
import { FolderCover } from "./FolderCover";

export function ProjectCard({ project, onOpen }: { project: Project; onOpen: () => void }) {
  const coverUrl = project.photos.find((photo) => photo.previewUrl)?.previewUrl;
  return (
    <Card className="min-w-0 gap-0 rounded-2xl border-0 bg-transparent py-0 shadow-none">
      <CardContent className="p-0">
        <button
          type="button"
          onClick={onOpen}
          aria-label={`打开项目：${project.name}`}
          className="group w-full rounded-2xl p-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <FolderCover
            coverUrl={coverUrl}
            crop
            className="transition-transform duration-200 group-hover:-translate-y-1 motion-reduce:transform-none"
          />
          <div className="pt-4 pb-1">
            <h3 className="truncate text-sm font-medium text-foreground">{project.name}</h3>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              创建于{" "}
              <time dateTime={project.createdAt}>{formatProjectDate(project.createdAt)}</time>
            </p>
          </div>
        </button>
      </CardContent>
    </Card>
  );
}
