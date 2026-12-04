import { useUiText } from "@/i18n/uiText";
import { useState } from "react";
import { ArrowRight, FolderPlus, ImagePlus, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ContinueProject } from "@/components/projects/ContinueProject";
import { ImportEmptyState } from "@/components/projects/ImportEmptyState";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { ProjectsToolbar } from "@/components/projects/ProjectsToolbar";
import {
  recentlyModifiedProjects,
  visibleProjects,
  type Project,
  type ProjectSort,
} from "@/features/projects/types";

type HomePageProps = {
  view?: "home" | "projects";
  projects: Project[];
  recentProject?: Project;
  onOpenProject: (id: string) => void;
  onAllProjects: () => void;
  onContinueProject: (id: string) => void;
  onImport: () => void;
  onCreateProject: () => void;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string) => void;
};

export function HomePage({
  view = "home",
  projects,
  recentProject,
  onOpenProject,
  onAllProjects,
  onContinueProject,
  onImport,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
}: HomePageProps) {
  const translateUi = useUiText();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ProjectSort>("updated");
  const filtered =
    view === "home" ? recentlyModifiedProjects(projects) : visibleProjects(projects, query, sort);

  return (
    <PageLayout>
      <PageHeader
        title={view === "home" ? translateUi("工作台") : translateUi("项目")}
        description={
          view === "home"
            ? translateUi("从最近修改的项目，继续你的创作。")
            : translateUi("浏览和管理你的全部照片项目。")
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={onCreateProject}
              className="h-9 rounded-[10px] border-border/70 px-3 text-xs font-normal shadow-none"
            >
              <FolderPlus aria-hidden="true" className="size-3.5" />
              {translateUi("新建项目")}
            </Button>
            <Button onClick={onImport} className="h-9 rounded-[10px] px-3.5 text-xs">
              <ImagePlus aria-hidden="true" className="size-3.5" />
              {translateUi("导入照片")}
            </Button>
          </>
        }
      />

      {view === "home" && recentProject && recentProject.photos.length > 0 && (
        <ContinueProject
          project={recentProject}
          onOpen={() => onContinueProject(recentProject.id)}
        />
      )}

      <section aria-label={translateUi("项目列表")} className="mt-6">
        {view === "home" ? (
          <div className="flex h-8 items-center justify-between gap-4">
            <h2 className="text-base font-medium">{translateUi("最近修改")}</h2>
            <Button
              variant="ghost"
              onClick={onAllProjects}
              className="h-8 gap-1.5 rounded-[10px] px-2 text-xs font-normal text-muted-foreground"
            >
              {translateUi("查看全部")} <ArrowRight aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        ) : (
          <ProjectsToolbar
            query={query}
            onQueryChange={setQuery}
            sort={sort}
            onSortChange={setSort}
          />
        )}
        {projects.length === 0 ? (
          <div className="mt-6">
            <ImportEmptyState onImport={onImport} />
          </div>
        ) : filtered.length === 0 ? (
          <div
            role="status"
            className="flex min-h-56 flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
          >
            <SearchX aria-hidden="true" className="size-6" strokeWidth={1.5} />
            {translateUi("没有找到匹配的项目")}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-x-4 gap-y-5">
            {filtered.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onOpen={() => onOpenProject(project.id)}
                onRename={(name) => onRenameProject(project.id, name)}
                onDelete={() => onDeleteProject(project.id)}
                dateKind={view === "home" ? "updated" : "created"}
              />
            ))}
          </div>
        )}
      </section>
      <p className="mt-8 text-center text-[11px] text-muted-foreground/65">
        {translateUi("也可以将照片拖入这里，开始一个新项目")}
      </p>
    </PageLayout>
  );
}
