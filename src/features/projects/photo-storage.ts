import { uiText } from "@/i18n/uiText";
import { createId } from "@/lib/id";
import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import { readPhotoMetadata, type PhotoMetadata } from "@/features/editor/photo-metadata";
import type { Project, ProjectPhoto } from "./types";
import { attachPhotoEditorState } from "@/features/editor/editor-parameters";
import {
  createPhotoEditDocument,
  readPhotoEditDocument,
  type PhotoEditDocument,
} from "@/features/editor/photo-edit-document";

export const rawExtensions = [
  "3fr",
  "ari",
  "arq",
  "arw",
  "cr2",
  "cr3",
  "crw",
  "dcs",
  "dcr",
  "dng",
  "erf",
  "fff",
  "iiq",
  "kdc",
  "mef",
  "mos",
  "mrw",
  "nef",
  "nrw",
  "orf",
  "pef",
  "raf",
  "raw",
  "rw2",
  "rwl",
  "sr2",
  "srf",
  "srw",
  "x3f",
];

type CatalogProject = Omit<Project, "photos"> & {
  photos: Pick<ProjectPhoto, "id" | "name" | "assetId" | "adjustments" | "editorState">[];
};

type StoredPhoto = {
  id: string;
  name: string;
  byteLength: number;
  originalPath: string;
  previewPath?: string | null;
  previewKind: "original" | "embedded" | "none";
  metadata: PhotoMetadata;
  metadataStatus: "ready" | "unavailable";
  isRaw: boolean;
  editDocument?: PhotoEditDocument | null;
};

type BrowserAsset = Omit<StoredPhoto, "originalPath" | "previewPath"> & { file: File };
let database: Promise<IDBDatabase> | undefined;
// Compare project snapshots to their own last saved state. A local edit of the
// same asset must not be overwritten by an unrelated project/catalog save.
let savedProjectEdits = new Map<string, string>();

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("rawer-photo-library", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("assets", { keyPath: "id" });
      request.result.createObjectStore("workspace");
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      database = undefined;
      reject(request.error);
    };
    request.onblocked = () => {
      database = undefined;
      reject(new Error("照片库正由其他窗口升级，请关闭其他窗口后重试"));
    };
  });
  return database;
}

async function readValue<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store);
    const request = transaction.objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function writeValue(store: string, value: unknown, key?: IDBValidKey) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(store, "readwrite");
    const target = transaction.objectStore(store);
    if (key === undefined) target.put(value);
    else target.put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error("照片库写入已中止"));
  });
}

function hydrateNative(asset: StoredPhoto): ProjectPhoto {
  const photo: ProjectPhoto = {
    id: asset.id,
    assetId: asset.id,
    name: asset.name,
    originalPath: asset.originalPath,
    byteLength: asset.byteLength,
    previewUrl: asset.previewPath ? convertFileSrc(asset.previewPath) : undefined,
    thumbnailUrl: asset.previewPath ? convertFileSrc(asset.previewPath) : undefined,
    previewKind: asset.previewKind,
    metadata: asset.metadata,
    metadataStatus: asset.metadataStatus,
    isRaw: asset.isRaw,
  };
  if (asset.editDocument) photo.editorState = readPhotoEditDocument(photo, asset.editDocument);
  return attachPhotoEditorState(photo);
}

function hydrateBrowser(asset: BrowserAsset): ProjectPhoto {
  const previewUrl = asset.isRaw ? undefined : URL.createObjectURL(asset.file);
  return attachPhotoEditorState({
    id: asset.id,
    assetId: asset.id,
    name: asset.name,
    file: asset.file,
    byteLength: asset.byteLength,
    metadata: asset.metadata,
    metadataStatus: asset.metadataStatus,
    isRaw: asset.isRaw,
    previewKind: asset.previewKind,
    previewUrl,
    thumbnailUrl: previewUrl,
  });
}

export async function storeImportedPhoto(
  file: File,
  { persist = true, projectId }: { persist?: boolean; projectId?: string } = {},
): Promise<ProjectPhoto> {
  if (isTauri()) {
    const asset = await invoke<StoredPhoto>(
      "import_photo",
      new Uint8Array(await file.arrayBuffer()),
      {
        headers: {
          "x-file-name": encodeURIComponent(file.name),
          ...(!persist ? { "x-reuse-existing": "true" } : {}),
          ...(projectId ? { "x-project-id": encodeURIComponent(projectId) } : {}),
        },
      },
    );
    return hydrateNative(asset);
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const isRaw = rawExtensions.includes(extension);
  const metadata = await readPhotoMetadata(file);
  const asset: BrowserAsset = {
    id: createId(),
    name: file.name,
    file,
    byteLength: file.size,
    metadata,
    metadataStatus: Object.values(metadata).some((value) => value !== undefined)
      ? "ready"
      : "unavailable",
    isRaw,
    previewKind: isRaw ? "none" : "original",
  };
  if (persist) await writeValue("assets", asset);
  return hydrateBrowser(asset);
}

export async function createStoredProject(name: string): Promise<Project> {
  if (!isTauri()) throw new Error("浏览器版不支持创建本地项目目录");
  const project = await invoke<CatalogProject>("create_project", { name });
  return { ...project, photos: [] };
}

export async function renameStoredProject(projectId: string, name: string): Promise<Project> {
  if (!isTauri()) throw new Error("浏览器版不支持重命名本地项目目录");
  const project = await invoke<CatalogProject>("rename_project", { projectId, name });
  return { ...project, photos: [] };
}

export async function deleteStoredProject(projectId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke("delete_project", { projectId });
}

export async function deleteStoredPhoto(assetId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke("delete_photo", { assetId });
}

export function workspaceSnapshot(projects: Project[]): CatalogProject[] {
  return projects.map(({ photos, ...project }) => ({
    ...project,
    photos: photos.map((photo) => ({
      id: photo.id,
      name: photo.name,
      assetId: photo.assetId,
      editorState: createPhotoEditDocument(photo).editorState,
    })),
  }));
}

export async function saveProjects(projects: Project[]) {
  const snapshot = workspaceSnapshot(projects);
  if (isTauri()) {
    const changed = new Map<string, string>();
    for (const project of snapshot)
      for (const photo of project.photos) {
        if (!photo.assetId || !photo.editorState) continue;
        const serialized = JSON.stringify(photo.editorState);
        if (savedProjectEdits.get(photo.assetId) === serialized) delete photo.editorState;
        else changed.set(photo.assetId, serialized);
      }
    await invoke("save_workspace", { projects: snapshot });
    changed.forEach((value, id) => savedProjectEdits.set(id, value));
  } else await writeValue("workspace", { version: 2, projects: snapshot }, "current");
}

/** Local editor sessions have sidecars even when they do not belong to a project. */
export async function savePhotoEdits(photos: ProjectPhoto[]) {
  if (!isTauri()) return;
  await invoke("save_photo_edits", {
    photos: photos
      .filter((photo) => photo.assetId)
      .map((photo) => ({
        assetId: photo.assetId!,
        document: createPhotoEditDocument(photo),
      })),
  });
}

function defaultProject(): Project {
  const now = new Date().toISOString();
  return {
    id: "default-project",
    name: uiText("默认项目"),
    createdAt: now,
    updatedAt: now,
    photos: [],
  };
}

function createLimiter(limit: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const next = () => {
    active -= 1;
    queue.shift()?.();
  };
  return <T>(task: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        active += 1;
        void task().then(resolve, reject).finally(next);
      };
      if (active < limit) run();
      else queue.push(run);
    });
}

export async function loadProjects(): Promise<Project[] | undefined> {
  let catalog: CatalogProject[] | null | undefined;
  if (isTauri()) catalog = await invoke<CatalogProject[] | null>("load_workspace");
  else {
    const stored = await readValue<{ version: number; projects: CatalogProject[] }>(
      "workspace",
      "current",
    );
    if (stored && ![1, 2].includes(stored.version)) throw new Error("照片库版本暂不支持");
    catalog = stored?.projects ?? [defaultProject()];
  }
  catalog ??= [];
  const loadedDocuments = new Map<string, string>();
  // Reading a photo cache and its XMP is quick, but a cold library may still
  // build embedded previews. Cap total concurrency so a large project cannot
  // exhaust memory or disk throughput while the catalog stays in order.
  const waitForSlot = createLimiter(4);
  const result = await Promise.all(
    catalog.map(async (project) => {
      const photos = await Promise.all(
        project.photos.map((photo) =>
          waitForSlot<ProjectPhoto>(async () => {
            if (!photo.assetId) {
              return {
                ...photo,
                ...(isTauri() ? { editorState: undefined, adjustments: undefined } : {}),
              };
            }
            try {
              const nativeAsset = isTauri()
                ? await invoke<StoredPhoto>("load_photo", { id: photo.assetId })
                : undefined;
              const asset = nativeAsset
                ? hydrateNative(nativeAsset)
                : await readValue<BrowserAsset>("assets", photo.assetId).then((value) => {
                    if (!value) throw new Error("原始图片不存在");
                    return hydrateBrowser(value);
                  });
              if (nativeAsset?.editDocument)
                loadedDocuments.set(
                  photo.assetId,
                  JSON.stringify(nativeAsset.editDocument.editorState),
                );
              return attachPhotoEditorState({
                ...asset,
                ...photo,
                // Native photo edits come exclusively from XMP, never the JSON index.
                editorState: nativeAsset ? asset.editorState : photo.editorState,
              });
            } catch {
              return {
                ...photo,
                ...(isTauri() ? { editorState: undefined, adjustments: undefined } : {}),
                metadata: {},
                metadataStatus: "unavailable",
                previewKind: "none",
              };
            }
          }),
        ),
      );
      return { ...project, photos };
    }),
  );
  if (isTauri()) savedProjectEdits = loadedDocuments;
  return result;
}
