import { describe, expect, it, vi } from "vite-plus/test";
import { workspaceSnapshot } from "./photo-storage";
import type { Project } from "./types";

const native = vi.hoisted(() => ({ invoke: vi.fn(), isTauri: vi.fn(() => true) }));
vi.mock("@tauri-apps/api/core", () => ({
  ...native,
  convertFileSrc: (path: string) => `asset:${path}`,
}));

describe("persisted photo library", () => {
  it("opens local browser photos without writing them to the project library", async () => {
    const { storeImportedPhoto } = await import("./photo-storage");
    const open = vi.fn();
    vi.stubGlobal("indexedDB", { open });
    native.isTauri.mockReturnValue(false);
    let previewUrl: string | undefined;
    try {
      const file = new File([new Uint8Array([1, 2, 3])], "local.png", { type: "image/png" });
      const photo = await storeImportedPhoto(file, { persist: false });
      previewUrl = photo.previewUrl;
      expect(photo).toMatchObject({ name: "local.png", file, previewKind: "original" });
      expect(photo.previewUrl).toMatch(/^blob:/);
      expect(open).not.toHaveBeenCalled();
    } finally {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      native.isTauri.mockReturnValue(true);
      vi.unstubAllGlobals();
    }
  });

  it("stores stable asset references and adjustments without runtime preview URLs or original bytes", () => {
    const project: Project = {
      id: "project",
      name: "Test",
      createdAt: "now",
      updatedAt: "now",
      photos: [
        {
          id: "photo",
          assetId: "asset",
          name: "photo.CR3",
          previewUrl: "blob:temporary",
          originalPath: "/runtime/original.CR3",
          metadata: { iso: 800 },
          adjustments: { exposure: 0.5, contrast: 10, saturation: 0 },
        },
      ],
    };
    expect(workspaceSnapshot([project])[0].photos).toEqual([
      {
        id: "photo",
        name: "photo.CR3",
        assetId: "asset",
        adjustments: project.photos[0].adjustments,
      },
    ]);
    expect(project.photos[0].metadata?.iso).toBe(800);
  });

  it("sends binary image bytes to Rust and restores its cached metadata and preview", async () => {
    const { storeImportedPhoto, loadProjects } = await import("./photo-storage");
    const asset = {
      id: "asset",
      name: "山间.CR3",
      originalPath: "/library/original.cr3",
      previewPath: "/library/preview.jpg",
      previewKind: "embedded",
      metadata: { iso: 800, aperture: 2.8 },
      metadataStatus: "ready",
      isRaw: true,
      byteLength: 3,
    };
    native.invoke.mockResolvedValueOnce(asset);
    const file = new File([new Uint8Array([1, 2, 3])], "山间.CR3");
    const photo = await storeImportedPhoto(file);
    expect(native.invoke).toHaveBeenLastCalledWith("import_photo", new Uint8Array([1, 2, 3]), {
      headers: { "x-file-name": encodeURIComponent(file.name) },
    });
    expect(photo).toMatchObject({
      id: "asset",
      assetId: "asset",
      previewUrl: "asset:/library/preview.jpg",
      metadata: { iso: 800 },
      isRaw: true,
    });
    native.invoke
      .mockResolvedValueOnce([
        {
          id: "project",
          name: "Test",
          createdAt: "now",
          updatedAt: "now",
          photos: [
            {
              id: "asset",
              name: file.name,
              assetId: "asset",
              adjustments: { exposure: 0.5, contrast: 0, saturation: 0 },
            },
          ],
        },
      ])
      .mockResolvedValueOnce(asset);
    const projects = await loadProjects();
    expect(projects?.[0].photos[0]).toMatchObject({
      metadata: { iso: 800 },
      adjustments: { exposure: 0.5 },
      previewUrl: "asset:/library/preview.jpg",
    });
  });
});
