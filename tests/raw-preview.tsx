// Browser-only integration harness. It mounts the actual editor with native
// reference pixels, exercises the real hook, and counts all mocked IPC calls.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockConvertFileSrc } from "@tauri-apps/api/mocks";
import { EditorPage } from "@/components/editor/EditorPage";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RawPreviewRenderer, decodePreviewPixels } from "@/features/editor/raw-preview-renderer";
import { rawEngine } from "@/features/editor/raw-engine";
import { useProjects } from "@/features/projects/use-projects";
import reference from "../src-tauri/crates/rawer-engine/tests/fixtures/gpu-reference.json";
import fragmentShader from "../src-tauri/crates/rawer-engine/src/preview.frag?raw";
import "@/App.css";

const result = document.querySelector("#result")!;
const metrics = {
  parityCases: 0,
  maxChannelError: 0,
  prepare: 0,
  pixelTransfers: 0,
  pngRenders: 0,
  edits: 0,
  frameHashes: [] as number[],
  lastFrameMs: 0,
};
let editAt = 0;
const report = () => {
  result.textContent = JSON.stringify(metrics);
};
try {
  const pixels = new Float32Array(reference.pixels.flat());
  const source = { width: reference.width, height: reference.height, pixels };
  const renderer = new RawPreviewRenderer(source, fragmentShader);
  const readback = document.createElement("canvas");
  readback.width = source.width;
  readback.height = source.height;
  const context = readback.getContext("2d", { willReadFrequently: true })!;
  for (const { settings, expected } of reference.cases) {
    renderer.render(settings);
    context.drawImage(renderer.canvas, 0, 0);
    const rgba = context.getImageData(0, 0, source.width, source.height).data;
    for (let i = 0; i < expected.length; i++) {
      const actual = rgba[Math.floor(i / 3) * 4 + (i % 3)];
      metrics.maxChannelError = Math.max(metrics.maxChannelError, Math.abs(actual - expected[i]));
    }
    metrics.parityCases++;
  }
  renderer.dispose();
  if (metrics.maxChannelError > 2)
    throw new Error(`GPU/CPU pixels differ: ${metrics.maxChannelError}`);
  const usingRaw = new URLSearchParams(location.search).has("raw");
  let bytes: ArrayBuffer;
  if (usingRaw) {
    bytes = await fetch("/tests/fixtures/__raw-preview.bin").then((r) => r.arrayBuffer());
  } else {
    bytes = new ArrayBuffer(16 + pixels.byteLength);
    const header = new DataView(bytes);
    [0x31525752, source.width, source.height, 3].forEach((value, i) =>
      header.setUint32(i * 4, value, true),
    );
    new Float32Array(bytes, 16).set(pixels);
  }
  const image = decodePreviewPixels(bytes);
  (window as Window & { isTauri: boolean }).isTauri = true;
  mockConvertFileSrc("macos");
  const baselineUrl = usingRaw ? "/tests/fixtures/__raw-preview.bin.png" : readback.toDataURL();
  rawEngine.baselineUrl = () => baselineUrl;
  const catalog = [
    {
      id: "isolation-test",
      name: "Photo isolation",
      createdAt: "now",
      updatedAt: "now",
      photos: [
        { id: "test", assetId: "test", name: "Canon-EOS-R6.CR3" },
        { id: "untouched", assetId: "untouched", name: "未调色.CR3" },
        {
          id: "saved",
          assetId: "saved",
          name: "已有设置.CR3",
          adjustments: {
            exposure: -0.4,
            contrast: 17,
            saturation: 8,
            temperature: -15,
            highlights: -21,
          },
        },
      ],
    },
  ];
  mockIPC(async (command, payload) => {
    if (command === "load_workspace") return catalog;
    if (command === "save_workspace") return;
    if (command === "load_photo")
      return {
        id: payload?.id,
        name: catalog[0].photos.find((p) => p.id === payload?.id)?.name,
        originalPath: "/test.CR3",
        previewPath: null,
        previewKind: "none",
        byteLength: bytes.byteLength,
        isRaw: true,
        metadataStatus: "ready",
        metadata: { make: "Canon", model: "EOS R6" },
      };
    if (command === "prepare_raw_photo") {
      metrics.prepare++;
      report();
      return {
        engineVersion: 1,
        width: image.width,
        height: image.height,
        previewWidth: image.width,
        previewHeight: image.height,
        baselinePath: "test",
        camera: "Canon",
        warnings: ["此照片使用基础相机色彩配置，颜色可能与相机直出不同"],
        fragmentShader,
      };
    }
    if (command === "load_raw_preview_pixels") {
      metrics.pixelTransfers++;
      report();
      return bytes;
    }
    if (command === "render_raw_preview") {
      metrics.pngRenders++;
      report();
      throw new Error("Unexpected native PNG render on GPU path");
    }
    throw new Error(`Unexpected command: ${command}`);
  });
  function EditorHarness() {
    const { projects, ready, updatePhotoAdjustments } = useProjects();
    const [activePhotoId, setActivePhotoId] = useState("test");
    const photos = projects.find((project) => project.id === "isolation-test")?.photos ?? [];
    const adjustments = photos.find((photo) => photo.id === activePhotoId)?.adjustments;
    useEffect(() => {
      const frame = requestAnimationFrame(() => {
        metrics.lastFrameMs = editAt ? Math.round((performance.now() - editAt) * 10) / 10 : 0;
        metrics.frameHashes = Array.from(document.querySelectorAll("canvas")).map((canvas) => {
          const data = canvas
            .getContext("2d")!
            .getImageData(0, 0, canvas.width, canvas.height).data;
          let hash = 2166136261;
          for (const value of data) hash = Math.imul(hash ^ value, 16777619);
          return hash >>> 0;
        });
        report();
      });
      return () => cancelAnimationFrame(frame);
    }, [adjustments, activePhotoId]);
    if (!ready) return <p>Loading test library</p>;
    return (
      <TooltipProvider>
        <EditorPage
          photos={photos}
          activePhotoId={activePhotoId}
          onSelect={(id) => {
            editAt = 0;
            setActivePhotoId(id);
          }}
          onBack={() => {}}
          onAdjustmentsChange={(photoId, next) => {
            editAt = performance.now();
            metrics.edits++;
            report();
            updatePhotoAdjustments("isolation-test", photoId, next);
          }}
        />
      </TooltipProvider>
    );
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <EditorHarness />
    </StrictMode>,
  );
  report();
} catch (error) {
  result.textContent = `FAIL: ${String(error)}`;
}
