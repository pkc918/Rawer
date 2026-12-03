import "@tensorflow/tfjs-backend-cpu";
import { setThreadsCount, setWasmPaths } from "@tensorflow/tfjs-backend-wasm";
import wasmPath from "@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url";
import wasmSimdPath from "@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url";
import wasmThreadedPath from "@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url";
import { getBackend, setBackend, tensor4d, type Tensor } from "@tensorflow/tfjs-core";
import { loadGraphModel, type GraphModel } from "@tensorflow/tfjs-converter";
import type { SceneLabels } from "./smart-masks";

import {
  deepLabAssetUrl,
  deepLabCacheName,
  hasCachedDeepLab,
  type SmartMaskModelRequest,
} from "./deeplab-model";

let model: Promise<GraphModel> | undefined;
let backend: Promise<void> | undefined;

async function initializeBackend() {
  const absoluteUrl = (path: string) => new URL(path, self.location.href).href;
  try {
    // Resolve binaries bundled with Rawer, including on the desktop asset protocol.
    setWasmPaths({
      "tfjs-backend-wasm.wasm": absoluteUrl(wasmPath),
      "tfjs-backend-wasm-simd.wasm": absoluteUrl(wasmSimdPath),
      "tfjs-backend-wasm-threaded-simd.wasm": absoluteUrl(wasmThreadedPath),
    });
    setThreadsCount(Math.min(4, self.navigator.hardwareConcurrency || 1));
    if (await setBackend("wasm")) return;
  } catch (error) {
    console.warn("Rawer DeepLab WebAssembly initialization", error);
  }
  await setBackend("cpu");
}

class ModelDownloadRequired extends Error {}

async function fetchModel(
  cache: Cache | undefined,
  allowDownload: boolean,
  url: RequestInfo | URL,
  options?: RequestInit,
) {
  const cached = await cache?.match(url).catch(() => undefined);
  if (cached) return cached;
  if (!allowDownload) throw new ModelDownloadRequired();
  // The caller supplies only versioned model files. Photo tensors never leave the worker.
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(45_000) });
  if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
    throw new Error("无法下载本地分割模型，请检查网络后重试");
  }
  await cache?.put(url, response.clone()).catch(() => {});
  return response;
}

async function segmenter(allowDownload: boolean) {
  if (model) return model;
  if (!allowDownload && !(await hasCachedDeepLab())) throw new ModelDownloadRequired();
  const cache = await globalThis.caches?.open(deepLabCacheName).catch(() => undefined);
  backend ??= initializeBackend();
  model ??= backend
    .then(() =>
      loadGraphModel(deepLabAssetUrl("model.json"), {
        fetchFunc: (url, options) => fetchModel(cache, allowDownload, url, options),
        weightUrlConverter: async (name) => deepLabAssetUrl(name),
      }),
    )
    .catch((error: unknown) => {
      model = undefined;
      throw error;
    });
  return model;
}

async function segment(image: ImageData): Promise<SceneLabels> {
  const graph = await segmenter(false);
  const inputScale = Math.min(1, 513 / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * inputScale));
  const height = Math.max(1, Math.round(image.height * inputScale));
  const rgb = new Int32Array(width * height * 3);
  for (let y = 0, next = 0; y < height; y++) {
    const row = Math.floor(((y + 0.5) * image.height) / height) * image.width;
    for (let x = 0; x < width; x++) {
      const i = (row + Math.floor(((x + 0.5) * image.width) / width)) * 4;
      rgb[next++] = image.data[i];
      rgb[next++] = image.data[i + 1];
      rgb[next++] = image.data[i + 2];
    }
  }
  try {
    return await classify(graph, rgb, width, height);
  } catch (error) {
    if (getBackend() !== "wasm") throw error;
    console.warn("Rawer DeepLab WebAssembly inference", error);
    await setBackend("cpu");
    return classify(graph, rgb, width, height);
  }
}

async function classify(
  graph: GraphModel,
  rgb: Int32Array,
  width: number,
  height: number,
): Promise<SceneLabels> {
  const input = tensor4d(rgb, [1, height, width, 3], "int32");
  let output: Tensor | undefined;
  try {
    output = graph.execute(input, "SemanticPredictions") as Tensor;
    const [h, w] = output.shape.slice(-2);
    const data = await output.data();
    if (h * w !== data.length || h < 1 || w < 1 || h > 768 || w > 768)
      throw new Error("分割模型返回了无效尺寸");
    return { width: w, height: h, labels: Uint8Array.from(data as Int32Array) };
  } finally {
    input.dispose();
    output?.dispose();
  }
}

async function respond(data: SmartMaskModelRequest & { id: number }) {
  try {
    if (data.type === "install") {
      await segmenter(true);
      self.postMessage({ id: data.id, installed: true });
      return;
    }
    const result = await segment(data.pixels);
    self.postMessage({ id: data.id, result }, { transfer: [result.labels.buffer] });
  } catch (error) {
    if (error instanceof ModelDownloadRequired) {
      self.postMessage({ id: data.id, needsDownload: true });
      return;
    }
    console.warn("Rawer mask segmentation", error);
    self.postMessage({
      id: data.id,
      error:
        data.type === "install"
          ? "DeepLab 下载失败，请检查网络后重试。"
          : "智能选区生成失败，请重试。",
    });
  }
}

// Keep model loading, inference, and a possible backend switch in order.
let pending = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<SmartMaskModelRequest & { id: number }>) => {
  pending = pending.then(() => respond(data));
};
