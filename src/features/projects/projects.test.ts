import { describe, expect, it } from "vite-plus/test";
import { recentlyModifiedProjects, visibleProjects, type Project } from "./types";
import { isPhotoFile } from "./use-projects";

const projects: Project[] = [
  {
    id: "a",
    name: "Coast study",
    createdAt: "2026-10-20T08:00:00Z",
    updatedAt: "2026-11-03T08:00:00Z",
    photos: [],
  },
  {
    id: "b",
    name: "城市漫游",
    createdAt: "2026-11-02T08:00:00Z",
    updatedAt: "2026-11-02T08:00:00Z",
    photos: [],
  },
  {
    id: "c",
    name: "Coast sunset",
    createdAt: "2026-10-30T08:00:00Z",
    updatedAt: "2026-11-01T08:00:00Z",
    photos: [],
  },
];

describe("project discovery", () => {
  it("ranks recent projects by modification time rather than creation without mutating the source", () => {
    expect(recentlyModifiedProjects(projects).map((project) => project.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(projects.map((project) => project.id)).toEqual(["a", "b", "c"]);
    expect(visibleProjects(projects, "coast", "updated").map((project) => project.id)).toEqual([
      "a",
      "c",
    ]);
  });

  it("limits homepage recents to six while keeping every project available in the full list", () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      ...projects[0],
      id: String(index),
      updatedAt: new Date(Date.UTC(2026, 10, index + 1)).toISOString(),
    }));
    expect(recentlyModifiedProjects(many).map((project) => project.id)).toEqual([
      "8",
      "7",
      "6",
      "5",
      "4",
      "3",
    ]);
    expect(visibleProjects(many, "", "updated")).toHaveLength(9);
    expect(recentlyModifiedProjects([])).toEqual([]);
  });

  it("combines case-insensitive search with creation-time sorting without mutating the source", () => {
    expect(visibleProjects(projects, " COAST ", "newest").map((project) => project.id)).toEqual([
      "c",
      "a",
    ]);
    expect(projects.map((project) => project.id)).toEqual(["a", "b", "c"]);
  });

  it("supports oldest-first ordering and no-match results", () => {
    expect(visibleProjects(projects, "", "oldest").map((project) => project.id)).toEqual([
      "a",
      "c",
      "b",
    ]);
    expect(visibleProjects(projects, "不存在", "newest")).toEqual([]);
  });
});

describe("photo imports", () => {
  it("accepts camera RAW files even when their MIME type is missing", () => {
    expect(isPhotoFile({ name: "DSC_0024.CR3", type: "" })).toBe(true);
    expect(isPhotoFile({ name: "DSC_0025.nef", type: "application/octet-stream" })).toBe(true);
  });

  it("accepts ordinary image files and rejects unrelated files", () => {
    expect(isPhotoFile({ name: "photo.JPG", type: "" })).toBe(true);
    expect(isPhotoFile({ name: "photo.webp", type: "image/webp" })).toBe(true);
    expect(isPhotoFile({ name: "document.pdf", type: "application/pdf" })).toBe(false);
  });
});
