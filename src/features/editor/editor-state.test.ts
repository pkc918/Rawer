import { describe, expect, it } from "vite-plus/test";
import type { Project } from "@/features/projects/types";
import {
  createEditorSession,
  defaultAdjustments,
  editorProjectId,
  editorRoute,
  previewFilter,
} from "./editor-state";

const project: Project = {
  id: "p",
  name: "Test",
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
  photos: [
    { id: "a", name: "a.jpg" },
    { id: "b", name: "b.raw" },
    { id: "c", name: "c.jpg" },
  ],
};

describe("editor sessions", () => {
  it("opens the full project focused on a double-clicked photo including RAW placeholders", () => {
    expect(createEditorSession(project, undefined, "b")).toEqual({
      projectId: "p",
      photoIds: ["a", "b", "c"],
      activePhotoId: "b",
    });
  });
  it("keeps selected photos in project order, removes duplicates and stale IDs, and falls back to a valid active photo", () => {
    expect(createEditorSession(project, ["c", "a", "a", "deleted"], "b")).toEqual({
      projectId: "p",
      photoIds: ["a", "c"],
      activePhotoId: "a",
    });
    expect(project.photos.map((photo) => photo.id)).toEqual(["a", "b", "c"]);
  });
  it("does not create sessions for empty or deleted selections", () => {
    expect(createEditorSession(project, [])).toBeNull();
    expect(createEditorSession(project, ["deleted"])).toBeNull();
    expect(createEditorSession({ ...project, photos: [] })).toBeNull();
  });
  it("keeps editor destinations tied to a project rather than a global mutable session", () => {
    expect(editorProjectId(editorRoute("p"))).toBe("p");
    expect(editorProjectId("p")).toBeUndefined();
    expect(editorProjectId(null)).toBeUndefined();
  });
});

describe("ordinary image preview adjustments", () => {
  it("keeps defaults neutral and doubles preview brightness for one exposure stop", () => {
    expect(previewFilter(defaultAdjustments)).toBe("brightness(1) contrast(1) saturate(1)");
    expect(previewFilter({ exposure: 1, contrast: 20, saturation: -100 })).toBe(
      "brightness(2) contrast(1.2) saturate(0)",
    );
  });
});
