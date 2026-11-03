import { describe, expect, it } from "vite-plus/test";
import { withoutProject } from "./workspace-navigation";

describe("navigation after deleting a project", () => {
  it("cleans the deleted project's editor routes while keeping other editing sessions", () => {
    expect(
      withoutProject(
        {
          entries: [
            null,
            "photo-a",
            "editor:photo-a",
            "photo-b",
            "editor:photo-b",
            "editor:photo-a",
          ],
          index: 5,
        },
        "photo-a",
      ),
    ).toEqual({ entries: [null, "photo-b", "editor:photo-b", "projects"], index: 3 });
  });
  it("returns an open deleted project to the project list without duplicate destinations", () => {
    expect(withoutProject({ entries: [null, "projects", "photo-a"], index: 2 }, "photo-a")).toEqual(
      { entries: [null, "projects"], index: 1 },
    );
  });

  it("removes every deleted destination while preserving the current editor and other projects", () => {
    const history = {
      entries: [null, "photo-a", "photo-b", "editor", "photo-a", "photo-c"],
      index: 3,
    };
    expect(withoutProject(history, "photo-a")).toEqual({
      entries: [null, "photo-b", "editor", "photo-c"],
      index: 2,
    });
    expect(history.entries).toEqual([null, "photo-a", "photo-b", "editor", "photo-a", "photo-c"]);
  });

  it("keeps the home page active when its forward project is deleted", () => {
    expect(withoutProject({ entries: [null, "photo-a", "projects"], index: 0 }, "photo-a")).toEqual(
      { entries: [null, "projects"], index: 0 },
    );
  });

  it("retains a valid destination when all entries refer to the deleted project", () => {
    expect(withoutProject({ entries: ["photo-a"], index: 0 }, "photo-a")).toEqual({
      entries: ["projects"],
      index: 0,
    });
  });
});
