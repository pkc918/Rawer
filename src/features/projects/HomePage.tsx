import { useState } from "react";
import { FolderPlus, ImagePlus, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ContinueProject } from "./components/ContinueProject";
import { ImportEmptyState } from "./components/ImportEmptyState";
import { ProjectCard } from "./components/ProjectCard";
import { ProjectsToolbar } from "./components/ProjectsToolbar";
import { visibleProjects, type Project, type ProjectSort } from "./types";

type HomePageProps = {
  view?: "home" | "projects";
  projects: Project[];
  recentProject?: Project;
  onOpenProject: (id: string) => void;
  onImport: () => void;
  onCreateProject: () => void;
};

export function HomePage({
  view = "home",
  projects,
  recentProject,
  onOpenProject,
  onImport,
  onCreateProject,
}: HomePageProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ProjectSort>("newest");
  const filtered = visibleProjects(projects, query, sort);

  return (
    <PageLayout>
      <PageHeader
        title={view === "home" ? "工作台" : "项目"}
        description={view === "home" ? "整理照片，继续你的创作。" : "浏览和管理你的照片项目。"}
        actions={
          <>
            <Button
              variant="outline"
              onClick={onCreateProject}
              className="h-9 rounded-[10px] border-border/70 px-3 text-xs font-normal shadow-none"
            >
              <FolderPlus aria-hidden="true" className="size-3.5" />
              新建项目
            </Button>
            <Button onClick={onImport} className="h-9 rounded-[10px] px-3.5 text-xs">
              <ImagePlus aria-hidden="true" className="size-3.5" />
              导入照片
            </Button>
          </>
        }
      />

      {view === "home" && recentProject && (
        <ContinueProject project={recentProject} onOpen={() => onOpenProject(recentProject.id)} />
      )}

      <section aria-label="项目列表" className="mt-6">
        <ProjectsToolbar
          query={query}
          onQueryChange={setQuery}
          sort={sort}
          onSortChange={setSort}
        />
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
            没有找到匹配的项目
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-x-4 gap-y-5">
            {filtered.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onOpen={() => onOpenProject(project.id)}
              />
            ))}
          </div>
        )}
      </section>
      <p className="mt-8 text-center text-[11px] text-muted-foreground/65">
        也可以将照片拖入这里，开始一个新项目
      </p>
    </PageLayout>
  );
}
