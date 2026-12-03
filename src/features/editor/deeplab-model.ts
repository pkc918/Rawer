const base = "https://www.kaggle.com/models/tensorflow/deeplab/tfJs/ade20k/1/";
const files = ["model.json", "group1-shard1of3", "group1-shard2of3", "group1-shard3of3"];
export const deepLabCacheName = "rawer-deeplab-ade20k-v1";

export function deepLabAssetUrl(file: string) {
  if (!files.includes(file)) throw new Error("DeepLab 模型的权重清单无效");
  return `${base}${file}?tfjs-format=file`;
}

export async function hasCachedDeepLab() {
  try {
    const assets = await Promise.all(
      files.map((file) =>
        globalThis.caches?.match(deepLabAssetUrl(file), { cacheName: deepLabCacheName }),
      ),
    );
    return assets.every(Boolean);
  } catch {
    return false;
  }
}

export type SmartMaskModelRequest = { type: "install" } | { type: "analyze"; pixels: ImageData };
