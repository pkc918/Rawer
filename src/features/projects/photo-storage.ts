import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import { readPhotoMetadata, type PhotoMetadata } from "@/features/editor/photo-metadata";
import { demoProjects } from "./demo-projects";
import type { Project, ProjectPhoto } from "./types";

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
  photos: Pick<ProjectPhoto, "id" | "name" | "assetId" | "adjustments">[];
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
};

type BrowserAsset = Omit<StoredPhoto, "originalPath" | "previewPath"> & { file: File };
let database: Promise<IDBDatabase> | undefined;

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
  return {
    id: asset.id,
    assetId: asset.id,
    name: asset.name,
    originalPath: asset.originalPath,
    byteLength: asset.byteLength,
    previewUrl: asset.previewPath ? convertFileSrc(asset.previewPath) : undefined,
    previewKind: asset.previewKind,
    metadata: asset.metadata,
    metadataStatus: asset.metadataStatus,
    isRaw: asset.isRaw,
  };
}

function hydrateBrowser(asset: BrowserAsset): ProjectPhoto {
  return {
    id: asset.id,
    assetId: asset.id,
    name: asset.name,
    file: asset.file,
    byteLength: asset.byteLength,
    metadata: asset.metadata,
    metadataStatus: asset.metadataStatus,
    isRaw: asset.isRaw,
    previewKind: asset.previewKind,
    previewUrl: asset.isRaw ? undefined : URL.createObjectURL(asset.file),
  };
}

export async function storeImportedPhoto(
  file: File,
  { persist = true }: { persist?: boolean } = {},
): Promise<ProjectPhoto> {
  if (isTauri()) {
    const asset = await invoke<StoredPhoto>(
      "import_photo",
      new Uint8Array(await file.arrayBuffer()),
      {
        headers: { "x-file-name": encodeURIComponent(file.name) },
      },
    );
    return hydrateNative(asset);
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const isRaw = rawExtensions.includes(extension);
  const metadata = await readPhotoMetadata(file);
  const asset: BrowserAsset = {
    id: crypto.randomUUID(),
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

export function workspaceSnapshot(projects: Project[]): CatalogProject[] {
  return projects.map(({ photos, ...project }) => ({
    ...project,
    photos: photos.map(({ id, name, assetId, adjustments }) => ({
      id,
      name,
      assetId,
      adjustments,
    })),
  }));
}

export async function saveProjects(projects: Project[]) {
  const snapshot = workspaceSnapshot(projects);
  if (isTauri()) await invoke("save_workspace", { projects: snapshot });
  else await writeValue("workspace", { version: 1, projects: snapshot }, "current");
}

export async function loadProjects(): Promise<Project[] | undefined> {
  let catalog: CatalogProject[] | null | undefined;
  if (isTauri()) catalog = await invoke<CatalogProject[] | null>("load_workspace");
  else {
    const stored = await readValue<{ version: number; projects: CatalogProject[] }>(
      "workspace",
      "current",
    );
    if (stored && stored.version !== 1) throw new Error("照片库版本暂不支持");
    catalog = stored?.projects;
  }
  if (!catalog) return undefined;
  const demos = new Map(
    demoProjects.flatMap((project) => project.photos.map((photo) => [photo.id, photo] as const)),
  );
  const result: Project[] = [];
  for (const project of catalog) {
    const photos: ProjectPhoto[] = [];
    for (const photo of project.photos) {
      if (!photo.assetId) {
        photos.push({ ...demos.get(photo.id), ...photo });
        continue;
      }
      try {
        const asset = isTauri()
          ? hydrateNative(await invoke<StoredPhoto>("load_photo", { id: photo.assetId }))
          : await readValue<BrowserAsset>("assets", photo.assetId).then((value) => {
              if (!value) throw new Error("原始图片不存在");
              return hydrateBrowser(value);
            });
        photos.push({ ...asset, ...photo });
      } catch {
        photos.push({ ...photo, metadata: {}, metadataStatus: "unavailable", previewKind: "none" });
      }
    }
    result.push({ ...project, photos });
  }
  return result;
}
