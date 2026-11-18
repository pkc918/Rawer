import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createStoredProject,
  deleteStoredPhoto,
  deleteStoredProject,
  loadProjects,
  renameStoredProject,
  saveProjects,
  storeImportedPhoto,
  workspaceSnapshot,
} from "./photo-storage";
import type { Project } from "./types";
import { attachPhotoEditorState } from "@/features/editor/editor-parameters";
import { createPhotoEditDocument } from "@/features/editor/photo-edit-document";
import { sameAdjustments, hasAdjustments } from "@/features/editor/adjustments";
import {
  changeGradingAdjustments,
  changeCalibrationAdjustments,
  changeDetailAdjustments,
  changeOpticsAdjustments,
  changeMixerAdjustments,
} from "@/features/editor/adjustment-commands";

const native = vi.hoisted(() => ({ invoke: vi.fn(), isTauri: vi.fn(() => true) }));
vi.mock("@tauri-apps/api/core", () => ({
  ...native,
  convertFileSrc: (path: string) => `asset:${path}`,
}));

beforeEach(() => {
  native.invoke.mockReset();
  native.isTauri.mockReturnValue(true);
});

afterEach(() => vi.unstubAllGlobals());

function rawAsset(id: string, name: string) {
  return {
    id,
    name,
    originalPath: `/library/${id}/original.raw`,
    previewPath: `/library/${id}/preview.jpg`,
    previewKind: "embedded",
    metadata: { iso: 400 },
    metadataStatus: "ready",
    isRaw: true,
    byteLength: 3,
  };
}

describe("persisted photo library", () => {
  it("creates local project folders and imports originals into the requested folder", async () => {
    const project = {
      id: "project",
      name: "山野之间",
      createdAt: "now",
      updatedAt: "now",
      photos: [],
    };
    native.invoke.mockResolvedValueOnce(project);
    expect(await createStoredProject("山野之间")).toEqual(project);
    expect(native.invoke).toHaveBeenLastCalledWith("create_project", { name: "山野之间" });

    const asset = rawAsset("photo", "IMG_0001.ARW");
    native.invoke.mockResolvedValueOnce(asset);
    await storeImportedPhoto(new File([new Uint8Array([1, 2, 3])], asset.name), {
      projectId: project.id,
    });
    expect(native.invoke).toHaveBeenLastCalledWith("import_photo", new Uint8Array([1, 2, 3]), {
      headers: {
        "x-file-name": encodeURIComponent(asset.name),
        "x-project-id": project.id,
      },
    });

    native.invoke.mockResolvedValueOnce({ ...project, name: "新项目名" });
    await renameStoredProject(project.id, "新项目名");
    expect(native.invoke).toHaveBeenLastCalledWith("rename_project", {
      projectId: project.id,
      name: "新项目名",
    });

    await deleteStoredProject(project.id);
    expect(native.invoke).toHaveBeenLastCalledWith("delete_project", { projectId: project.id });
    await deleteStoredPhoto(asset.id);
    expect(native.invoke).toHaveBeenLastCalledWith("delete_photo", { assetId: asset.id });
  });

  it("ignores JSON index edits when XMP is absent or the native asset cannot be loaded", async () => {
    const photo = attachPhotoEditorState({
      id: "native",
      assetId: "native",
      name: "native.ARW",
      isRaw: true,
    });
    photo.editorState!.values.light.exposure = 1.5;
    native.invoke.mockImplementation(async (command, args) => {
      if (command === "load_workspace")
        return [
          {
            id: "p",
            name: "test",
            createdAt: "now",
            updatedAt: "now",
            photos: [photo, { ...photo, id: "missing", assetId: "missing" }],
          },
        ];
      if (command === "load_photo" && args.id === "native") return rawAsset("native", "native.ARW");
      throw new Error("Missing native asset");
    });
    const photos = (await loadProjects())![0].photos;
    expect(photos[0].adjustments?.exposure).toBe(0);
    expect(photos[0].editorState?.values.color.temperature).toBeNull();
    expect(photos[1].adjustments).toBeUndefined();
    expect(photos[1].editorState).toBeUndefined();
  });
  it("restores the sidecar before rendering instead of stale catalog edits", async () => {
    const asset = rawAsset("sidecar", "image.ARW");
    const document = createPhotoEditDocument({
      id: asset.id,
      assetId: asset.id,
      name: asset.name,
      isRaw: true,
    });
    document.editorState.values.light.exposure = 1.25;
    document.editorState.values.color.vibrance = -20;
    document.editorState.values.calibration.enabled = false;
    native.invoke.mockImplementation(async (command) => {
      if (command === "load_workspace")
        return [
          {
            id: "p",
            name: "test",
            createdAt: "now",
            updatedAt: "now",
            photos: [
              {
                id: "view",
                assetId: asset.id,
                name: asset.name,
                adjustments: { exposure: -2, contrast: 0, saturation: 0 },
              },
            ],
          },
        ];
      if (command === "load_photo") return { ...asset, editDocument: document };
      if (command === "save_workspace") return;
      throw new Error(`Unexpected command: ${command}`);
    });
    const projects = (await loadProjects())!;
    expect(projects[0].photos[0]).toMatchObject({
      id: "view",
      adjustments: { exposure: 1.25, vibrance: -20 },
      editorState: { values: { calibration: { enabled: false } } },
    });
    await saveProjects(projects);
    const unchanged = native.invoke.mock.calls
      .filter(([command]) => command === "save_workspace")
      .pop()![1].projects[0].photos[0];
    expect(unchanged).not.toHaveProperty("editorState");
    expect(unchanged).not.toHaveProperty("adjustments");
    // Renaming a project must not send old config over a local session's newer sidecar.
    await saveProjects([{ ...projects[0], name: "renamed" }]);
    expect(
      native.invoke.mock.calls.filter(([command]) => command === "save_workspace").pop()![1]
        .projects[0].photos[0],
    ).not.toHaveProperty("editorState");
    const edited = structuredClone(projects);
    edited[0].photos[0].editorState!.values.light.exposure = 0.5;
    await saveProjects(edited);
    expect(
      native.invoke.mock.calls.filter(([command]) => command === "save_workspace").pop()![1]
        .projects[0].photos[0].editorState.values.light.exposure,
    ).toBe(0.5);
  });

  it("reopens local native photos with their grouped sidecar and saves them outside a project", async () => {
    const { storeImportedPhoto, savePhotoEdits } = await import("./photo-storage");
    const asset = rawAsset("local-sidecar", "local.ARW");
    const document = createPhotoEditDocument({
      id: asset.id,
      assetId: asset.id,
      name: asset.name,
      isRaw: true,
    });
    document.editorState.values.light.exposure = 0.8;
    native.invoke.mockResolvedValue({ ...asset, editDocument: document });
    const photo = await storeImportedPhoto(new File([new Uint8Array([1, 2, 3])], asset.name), {
      persist: false,
    });
    expect(photo.adjustments?.exposure).toBe(0.8);
    expect(native.invoke.mock.calls[0][2].headers["x-reuse-existing"]).toBe("true");
    await savePhotoEdits([photo]);
    expect(native.invoke).toHaveBeenLastCalledWith("save_photo_edits", {
      photos: [{ assetId: asset.id, document }],
    });
  });

  it("keeps native previews when reopening saved editor state from either version", async () => {
    const original = attachPhotoEditorState({
      id: "photo",
      assetId: "photo",
      name: "photo.ARW",
      isRaw: true,
    });
    for (const schemaVersion of [1, 2] as const) {
      const state = structuredClone(original.editorState!);
      state.schemaVersion = schemaVersion;
      state.source.whiteBalance = "camera-calibration";
      state.source.profile = "camera-matched";
      for (const color of [state.defaults.color, state.values.color]) {
        color.temperature = 4786;
        color.tint = 50.2;
      }
      native.invoke.mockImplementation(async (command) => {
        if (command === "load_workspace")
          return [
            {
              id: "project",
              name: "Test",
              createdAt: "now",
              updatedAt: "now",
              photos: [{ ...original, editorState: state }],
            },
          ];
        if (command === "load_photo")
          return {
            ...rawAsset("photo", "photo.ARW"),
            editDocument: { version: 1, editorState: state },
          };
        throw new Error(`Unexpected command: ${command}`);
      });
      const projects = await loadProjects();
      expect(projects?.[0].photos[0]).toMatchObject({
        originalPath: "/library/photo/original.raw",
        previewUrl: "asset:/library/photo/preview.jpg",
        thumbnailUrl: "asset:/library/photo/preview.jpg",
        metadataStatus: "ready",
        editorState: { schemaVersion: 2, defaults: { color: { temperature: null, tint: null } } },
      });
    }
  });
  it("saves and reopens structured edits per photo including disabled calibration", async () => {
    let catalog: ReturnType<typeof workspaceSnapshot> = [];
    const xmp = new Map<string, ReturnType<typeof createPhotoEditDocument>>();
    native.invoke.mockImplementation(async (command, args) => {
      if (command === "save_workspace") {
        catalog = JSON.parse(JSON.stringify(args.projects));
        for (const project of catalog)
          for (const photo of project.photos) {
            if (photo.assetId && photo.editorState)
              xmp.set(photo.assetId, { version: 1, editorState: photo.editorState });
            delete photo.editorState;
          }
        return;
      }
      if (command === "load_workspace") return catalog;
      if (command === "load_photo")
        return { ...rawAsset(args.id, `${args.id}.CR3`), editDocument: xmp.get(args.id) };
      throw new Error(`Unexpected command: ${command}`);
    });
    const adjustments = changeGradingAdjustments(
      changeMixerAdjustments(undefined, {
        enabled: false,
        orange: { hue: 25, saturation: -45, luminance: 12 },
      }),
      {
        enabled: false,
        shadows: { hue: 230, saturation: 60, luminance: -15 },
        blending: 70,
        amount: 65,
      },
    );
    const withDetails = changeDetailAdjustments(adjustments, {
      enabled: false,
      sharpening: 65,
      radius: 1.4,
      masking: 50,
      luminanceNoise: 35,
      colorNoise: 25,
    });
    const withOptics = changeOpticsAdjustments(withDetails, {
      enabled: false,
      distortion: 35,
      vignette: 60,
      purpleAmount: 45,
      removeAberration: true,
    });
    const withCalibration = changeCalibrationAdjustments(withOptics, {
      enabled: false,
      shadowTint: 25,
      blueHue: -70,
      redSaturation: 40,
    });
    await saveProjects([
      {
        id: "mixer-library",
        name: "Mixer",
        createdAt: "now",
        updatedAt: "now",
        photos: [
          attachPhotoEditorState({
            id: "edited",
            assetId: "edited",
            name: "edited.CR3",
            isRaw: true,
            adjustments: withCalibration,
          }),
          { id: "untouched", assetId: "untouched", name: "untouched.CR3" },
        ],
      },
    ]);
    expect(catalog[0].photos[0]).not.toHaveProperty("adjustments");
    expect(xmp.get("edited")?.editorState.values.calibration.blueHue).toBe(-70);
    const reopened = await loadProjects();
    expect(sameAdjustments(reopened![0].photos[0].adjustments!, withCalibration)).toBe(true);
    expect(reopened?.[0].photos[0].editorState?.values.calibration.enabled).toBe(false);
    expect(hasAdjustments(reopened?.[0].photos[1].adjustments)).toBe(false);
  });
  it("keeps the native default project without seeding bundled demos", async () => {
    const project = {
      id: "default",
      name: "默认项目",
      createdAt: "now",
      updatedAt: "now",
      photos: [],
    };
    native.invoke.mockResolvedValueOnce([project]);
    const fetchRaw = vi.fn();
    vi.stubGlobal("fetch", fetchRaw);
    expect(await loadProjects()).toEqual([project]);
    expect(fetchRaw).not.toHaveBeenCalled();
  });

  it("does not seed demos when the saved library is empty", async () => {
    native.invoke.mockResolvedValueOnce([]);
    const fetchRaw = vi.fn();
    vi.stubGlobal("fetch", fetchRaw);
    expect(await loadProjects()).toEqual([]);
    expect(fetchRaw).not.toHaveBeenCalled();
  });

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

  it("stores stable asset references and grouped edits without runtime preview URLs or original bytes", () => {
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
    const stored = workspaceSnapshot([project])[0].photos[0];
    expect(Object.keys(stored).sort()).toEqual(["assetId", "editorState", "id", "name"]);
    expect(stored).toMatchObject({ id: "photo", name: "photo.CR3", assetId: "asset" });
    expect(stored.editorState?.values.light).toMatchObject({ exposure: 0.5, contrast: 10 });
    expect(stored.editorState?.values.color.saturation).toBe(0);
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
      adjustments: { exposure: 0 },
      previewUrl: "asset:/library/preview.jpg",
    });
  });
});
