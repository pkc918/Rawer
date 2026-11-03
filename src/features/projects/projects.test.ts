import { describe, expect, it } from "vite-plus/test";
import { visibleProjects, type Project } from "./types";
import { isPhotoFile } from "./use-projects";

const projects: Project[] = [
  { id: "a", name: "Coast study", createdAt: "2026-10-20T08:00:00Z", photos: [] },
  { id: "b", name: "城市漫游", createdAt: "2026-11-02T08:00:00Z", photos: [] },
  { id: "c", name: "Coast sunset", createdAt: "2026-10-30T08:00:00Z", photos: [] },
];

describe("project discovery", () => {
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
