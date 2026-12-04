import { useUiText } from "@/i18n/uiText";
import { ArrowDownWideNarrow, ChevronDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ProjectSort } from "@/features/projects/types";

const sortLabels: Record<ProjectSort, string> = {
  updated: "最近修改",
  newest: "创建时间：最新",
  oldest: "创建时间：最早",
  name: "项目名称",
};

type ProjectsToolbarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  sort: ProjectSort;
  onSortChange: (sort: ProjectSort) => void;
};

export function ProjectsToolbar({
  query,
  onQueryChange,
  sort,
  onSortChange,
}: ProjectsToolbarProps) {
  const translateUi = useUiText();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 className="text-base font-medium">{translateUi("全部项目")}</h2>
      <div className="flex items-center gap-2">
        <div className="relative w-40 sm:w-48">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground"
          />
          <Input
            aria-label={translateUi("搜索项目")}
            type="search"
            placeholder={translateUi("搜索项目")}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            className="h-8 rounded-[10px] border-border/60 pl-8 text-xs shadow-none md:text-xs"
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="h-8 gap-1.5 rounded-[10px] px-2 text-xs font-normal text-muted-foreground"
            >
              <ArrowDownWideNarrow aria-hidden="true" className="size-3.5" />
              <span className="hidden sm:inline">{translateUi(sortLabels[sort])}</span>
              <span className="sr-only sm:hidden">{translateUi("项目排序")}</span>
              <ChevronDown aria-hidden="true" className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="rounded-xl">
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(value) => onSortChange(value as ProjectSort)}
            >
              {(Object.entries(sortLabels) as [ProjectSort, string][]).map(([value, label]) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {translateUi(label)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
