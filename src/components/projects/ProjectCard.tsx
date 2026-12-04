import { useUiText } from "@/i18n/uiText";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { formatProjectDate, type Project } from "@/features/projects/types";
import { FolderCover } from "@/components/projects/FolderCover";
import { ProjectActionsMenu } from "@/components/projects/ProjectActionsMenu";
import { ProjectNameInput } from "@/components/projects/ProjectNameInput";

export function ProjectCard({
  project,
  onOpen,
  onRename,
  onDelete,
  dateKind = "created",
}: {
  project: Project;
  onOpen: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  dateKind?: "created" | "updated";
}) {
  const translateUi = useUiText();
  const [isRenaming, setIsRenaming] = useState(false);
  const coverUrl = project.photos.find((photo) => photo.previewUrl)?.previewUrl;
  const date = dateKind === "updated" ? project.updatedAt : project.createdAt;
  return (
    <Card className="group/project relative min-w-0 gap-0 rounded-2xl border-0 bg-transparent py-0 shadow-none">
      <CardContent className="p-3">
        <button
          type="button"
          onClick={onOpen}
          disabled={isRenaming}
          aria-label={translateUi("打开项目：{{v1}}", [project.name])}
          className="absolute inset-0 rounded-2xl outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
        />
        <div className="pointer-events-none relative">
          <FolderCover
            coverUrl={coverUrl}
            crop
            className="transition-transform duration-200 group-hover/project:-translate-y-1 motion-reduce:transform-none"
          />
          <div className="pt-4 pb-1">
            <div className="flex h-8 min-w-0 items-center">
              {isRenaming ? (
                <ProjectNameInput
                  name={project.name}
                  onSave={onRename}
                  onFinish={() => setIsRenaming(false)}
                  className="pointer-events-auto -ml-1.5 text-sm md:text-sm"
                />
              ) : (
                <h3 className="truncate text-sm font-medium text-foreground">{project.name}</h3>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {dateKind === "updated" ? translateUi("修改于") : translateUi("创建于")}{" "}
              <time dateTime={date}>{formatProjectDate(date)}</time>
            </p>
          </div>
        </div>
        <ProjectActionsMenu
          projectName={project.name}
          onRename={() => setIsRenaming(true)}
          onDelete={onDelete}
          className="absolute top-3 right-3 opacity-0 transition-opacity group-hover/project:opacity-100 group-focus-within/project:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
        />
      </CardContent>
    </Card>
  );
}
