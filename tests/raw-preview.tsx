import {
  applyBitmapCalibration,
  calibrationKeys,
  resolveCalibration,
} from "@/features/editor/calibration";
import { applyBitmapOptics, resolveOptics } from "@/features/editor/optics";
import { applyBitmapDetails, resolveDetails } from "@/features/editor/details";
import { applyBitmapGrading, gradingRanges, resolveGrading } from "@/features/editor/color-grading";
// Browser-only integration harness. It mounts the actual editor with native
// reference pixels, exercises the real hook, and counts all mocked IPC calls.
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockConvertFileSrc } from "@tauri-apps/api/mocks";
import type { Channel } from "@tauri-apps/api/core";
import { EditorPage } from "@/components/editor/EditorPage";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RawPreviewRenderer, decodePreviewPixels } from "@/features/editor/raw-preview-renderer";
import { drawBitmapAdjustments } from "@/features/editor/bitmap-adjustments";
import { applyBitmapEffects } from "@/features/editor/bitmap-effects";
import { applyBitmapCurves, resolveCurves } from "@/features/editor/curves";
import { applyBitmapMixer, mixerColors, resolveMixer } from "@/features/editor/color-mixer";
import { drawBitmapEffects, disposeBitmapEffects } from "@/features/editor/bitmap-effects-renderer";
import { useProjects } from "@/features/projects/use-projects";
import type { PhotoAdjustments } from "@/features/projects/types";
import type referenceFixture from "../src-tauri/crates/rawer-engine/tests/fixtures/gpu-reference.json";
import "@/App.css";

type ReferenceFixture = Omit<typeof referenceFixture, "cases"> & {
  cases: { settings: PhotoAdjustments; expected: number[] }[];
};

const result = document.querySelector("#result")!;
const metrics = {
  parityCases: 0,
  maxChannelError: 0,
  prepare: 0,
  pixelTransfers: 0,
  pngRenders: 0,
  detailRequests: 0,
  detailPoint: [] as number[],
  detailWindowSizes: [] as number[][],
  detailWindowMounts: 0,
  detailCanvasMounts: 0,
  detailOpacities: [] as number[],
  tileUploads: 0,
  edits: 0,
  frameHashes: [] as number[],
  lastFrameMs: 0,
  undoDepth: 0,
  redoDepth: 0,
  bitmapExportError: 0,
  bitmapSamples: [] as number[],
  bitmapParityCases: 0,
  bitmapGpuRenders: 0,
  maxBitmapChannelError: 0,
};
let editAt = 0;
const report = () => {
  result.textContent = JSON.stringify(metrics);
};
// Observe visible geometry and canvas identity to catch snapping/remounts during resize.
let observedDetailWindow: Element | null = null;
const detailCanvases = new WeakSet<Element>();
let presenceFrame = 0;
const samplePresence = () => {
  presenceFrame = 0;
  const panel = document.querySelector('[aria-label="细节检查窗口"]');
  if (!panel) return;
  metrics.detailOpacities.push(Math.round(Number(getComputedStyle(panel).opacity) * 1000) / 1000);
  metrics.detailOpacities = metrics.detailOpacities.slice(-48);
  report();
  if (["entering", "closing"].includes(panel.getAttribute("data-presence") ?? ""))
    presenceFrame = requestAnimationFrame(samplePresence);
};
const detailSizeObserver = new ResizeObserver(([entry]) => {
  const rect = entry.target.getBoundingClientRect();
  metrics.detailWindowSizes.push([rect.width, rect.height].map((v) => Math.round(v * 100) / 100));
  metrics.detailWindowSizes = metrics.detailWindowSizes.slice(-48);
  report();
});
const detailMountObserver = new MutationObserver(() => {
  const panel = document.querySelector('[aria-label="细节检查窗口"]');
  if (
    !presenceFrame &&
    panel &&
    ["entering", "closing"].includes(panel.getAttribute("data-presence") ?? "")
  )
    presenceFrame = requestAnimationFrame(samplePresence);
  if (panel !== observedDetailWindow) {
    detailSizeObserver.disconnect();
    observedDetailWindow = panel;
    if (panel) {
      metrics.detailWindowMounts++;
      detailSizeObserver.observe(panel);
    }
  }
  const canvas = document.querySelector('canvas[aria-label="原尺寸细节预览"]');
  if (canvas && !detailCanvases.has(canvas)) {
    detailCanvases.add(canvas);
    metrics.detailCanvasMounts++;
    report();
  }
});
detailMountObserver.observe(document.getElementById("root")!, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["data-presence"],
});
try {
  // Vite intentionally ignores src-tauri watches. Fetch the current native
  // fixture so regenerated shaders/calibration never remain in its module cache.
  const reference = (await fetch(
    new URLSearchParams(location.search).has("coordinates")
      ? "/src-tauri/crates/rawer-engine/tests/fixtures/white-balance-reference.json"
      : `/src-tauri/crates/rawer-engine/tests/fixtures/gpu-reference.json?t=${Date.now()}`,
  ).then((r) => r.json())) as ReferenceFixture;
  const fragmentShader = reference.fragmentShader;
  const pixels = new Float32Array(reference.pixels.flat());
  const source = { width: reference.width, height: reference.height, pixels };
  const renderer = new RawPreviewRenderer(source, fragmentShader, reference.whiteBalance);
  const readback = document.createElement("canvas");
  readback.width = source.width;
  readback.height = source.height;
  const context = readback.getContext("2d", { willReadFrequently: true })!;
  const uiOnly = new URLSearchParams(location.search).has("ui");
  const focusedOptics = new URLSearchParams(location.search).has("optics");
  for (const { settings, expected } of reference.cases.filter(
    (c) => !uiOnly && (!focusedOptics || "optics" in c.settings),
  )) {
    renderer.render(settings);
    context.drawImage(renderer.canvas, 0, 0);
    const rgba = context.getImageData(0, 0, source.width, source.height).data;
    for (let i = 0; i < expected.length; i++) {
      const actual = rgba[Math.floor(i / 3) * 4 + (i % 3)];
      metrics.maxChannelError = Math.max(metrics.maxChannelError, Math.abs(actual - expected[i]));
    }
    metrics.parityCases++;
  }
  // Tile replacement must retain the GL program and correctly resize all stages.
  for (const factor of [2, 1]) {
    const width = source.width * factor,
      height = source.height * factor;
    const resized = new Float32Array(width * height * 3);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = (Math.floor(y / factor) * source.width + Math.floor(x / factor)) * 3;
        resized.set(pixels.subarray(at, at + 3), (y * width + x) * 3);
      }
    renderer.uploadPixels({ width, height, pixels: resized });
    const test = reference.cases[0];
    renderer.render(test.settings);
    readback.width = width;
    readback.height = height;
    context.drawImage(renderer.canvas, 0, 0);
    const rgba = context.getImageData(0, 0, width, height).data;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        for (let c = 0; c < 3; c++) {
          const at = (Math.floor(y / factor) * source.width + Math.floor(x / factor)) * 3 + c;
          metrics.maxChannelError = Math.max(
            metrics.maxChannelError,
            Math.abs(rgba[(y * width + x) * 4 + c] - test.expected[at]),
          );
        }
    metrics.tileUploads++;
  }
  renderer.dispose();
  if (metrics.maxChannelError > 2)
    throw new Error(`GPU/CPU pixels differ: ${metrics.maxChannelError}`);
  const usingRaw = new URLSearchParams(location.search).has("raw");
  const nativeDetail = usingRaw
    ? await fetch("/tests/fixtures/__raw-detail.bin").then((r) =>
        r.ok ? r.arrayBuffer() : undefined,
      )
    : undefined;
  const nativeDetailInfo = nativeDetail
    ? await fetch("/tests/fixtures/__raw-detail.bin.json").then((r) => r.json())
    : undefined;
  const whiteBalance = usingRaw
    ? (await fetch("/tests/fixtures/__raw-preview.bin.json").then((r) => r.json())).whiteBalance
    : reference.whiteBalance;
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
  const raster = document.createElement("canvas");
  raster.width = 480;
  raster.height = 320;
  const rasterContext = raster.getContext("2d")!;
  const gradient = rasterContext.createLinearGradient(80, 0, 400, 0);
  gradient.addColorStop(0, "black");
  gradient.addColorStop(1, "white");
  rasterContext.fillStyle = gradient;
  rasterContext.fillRect(0, 0, 480, 320);
  ["rgb(100,120,140)", "rgb(150,110,90)", "rgb(110,140,100)", "red", "lime", "blue"].forEach(
    (color, index) => {
      rasterContext.fillStyle = color;
      rasterContext.fillRect(index * 80, 240, 80, 80);
    },
  );
  for (let x = 0; x < raster.width; x++) {
    rasterContext.fillStyle = `hsl(${(x / raster.width) * 360} 65% 50%)`;
    rasterContext.fillRect(x, 200, 1, 40);
  }
  const rasterUrl = raster.toDataURL();
  // Independently compare the GPU effects stage against CPU/export equations,
  // including distinct fine/broad radii and nonuniform color/edge samples.
  const effectsCanvas = document.createElement("canvas");
  effectsCanvas.width = raster.width;
  effectsCanvas.height = raster.height;
  const effectsContext = effectsCanvas.getContext("2d", { willReadFrequently: true })!;
  const basePixels = rasterContext.getImageData(0, 0, raster.width, raster.height);
  const effectSettings = [
    ...["texture", "clarity", "dehaze", "vignette"].flatMap((key) =>
      [-100, 100].map((value) => ({ [key]: value })),
    ),
    { grain: 100, grainSize: 0, grainRoughness: 0 },
    { grain: 100, grainSize: 100, grainRoughness: 100 },
    {
      texture: 60,
      clarity: -40,
      dehaze: 15,
      vignette: -40,
      grain: 65,
      grainSize: 75,
      grainRoughness: 90,
    },
  ];
  const curveSettings = resolveCurves();
  curveSettings.rgb = [
    { x: 0, y: 12 },
    { x: 96, y: 70 },
    { x: 166, y: 195 },
    { x: 255, y: 245 },
  ];
  curveSettings.red = [
    { x: 0, y: 18 },
    { x: 255, y: 240 },
  ];
  curveSettings.parametric.lights = 75;
  const detailSettings = [
    ...[0, 40, 150].map((sharpening) => ({ details: { ...resolveDetails(), sharpening } })),
    ...[0.5, 1, 3].map((radius) => ({ details: { ...resolveDetails(), sharpening: 100, radius } })),
    ...[0, 50, 100].map((masking) => ({
      details: { ...resolveDetails(), sharpening: 100, masking },
    })),
    ...[0, 50, 100].map((luminanceNoise) => ({ details: { ...resolveDetails(), luminanceNoise } })),
    ...[0, 50, 100].map((colorNoise) => ({ details: { ...resolveDetails(), colorNoise } })),
    ...[true, false].map((enabled) => ({
      details: {
        ...resolveDetails(),
        enabled,
        sharpening: 100,
        luminanceNoise: 60,
        colorNoise: 70,
      },
      texture: 35,
      clarity: -25,
      vignette: -30,
      grain: 20,
    })),
  ];
  const calibrationSettings = calibrationKeys.flatMap((key) =>
    [-100, 100].map((v) => ({
      calibration: { ...resolveCalibration(), [key]: v },
    })),
  );
  const previewSettings = [
    ...calibrationSettings,
    { calibration: { ...resolveCalibration(), enabled: false, blueHue: -100 } },
    {
      calibration: {
        ...resolveCalibration(),
        redHue: 50,
        greenSaturation: -50,
        blueHue: -80,
        shadowTint: 60,
      },
      curves: curveSettings,
      texture: 35,
      clarity: -25,
    },
    ...[
      { distortion: 100 },
      { distortion: -100 },
      { distortion: -100, constrainCrop: false },
      { vignette: 100 },
      { vignette: -100, midpoint: 0 },
      { red: 100, blue: -100 },
      { removeAberration: true },
      { purpleAmount: 100, purpleHue: 280, purpleRange: 90 },
      { greenAmount: 100, greenRange: 90 },
      { enabled: false, distortion: 100, vignette: 100 },
    ].map((patch) => ({ optics: resolveOptics(patch) })),
    ...detailSettings,
    ...effectSettings,
    ...[0, 50, 100].map((refineSaturation) => ({
      curves: { ...curveSettings, refineSaturation },
      texture: 35,
      clarity: -25,
      grain: 45,
      vignette: -30,
    })),
    ...mixerColors.flatMap(({ key }) =>
      [-100, 100].map((amount) => {
        const mixer = resolveMixer();
        mixer[key] = { hue: amount, saturation: amount, luminance: amount / 2 };
        return { mixer };
      }),
    ),
    ...gradingRanges.flatMap(({ key }) =>
      [-100, 0, 100].map((luminance) => {
        const grading = resolveGrading();
        grading[key] = { hue: 230, saturation: 100, luminance };
        return { grading };
      }),
    ),
    ...[true, false].map((enabled) => {
      const mixer = resolveMixer();
      mixer.enabled = enabled;
      mixer.red = { hue: 80, saturation: -60, luminance: 30 };
      mixer.blue = { hue: -70, saturation: 50, luminance: -35 };
      const grading = resolveGrading();
      grading.enabled = enabled;
      grading.shadows = { hue: 230, saturation: 60, luminance: -20 };
      grading.highlights = { hue: 35, saturation: 45, luminance: 15 };
      return { mixer, grading, curves: curveSettings, texture: 35, clarity: -25 };
    }),
  ];
  for (const patch of previewSettings.filter((p) => !uiOnly && (!focusedOptics || "optics" in p))) {
    const settings: PhotoAdjustments = { exposure: 0, contrast: 0, saturation: 0, ...patch };
    effectsContext.putImageData(basePixels, 0, 0);
    if (drawBitmapEffects(effectsContext, basePixels.data, settings)) metrics.bitmapGpuRenders++;
    else throw new Error("Bitmap GPU effects unexpectedly unavailable");
    const expected = basePixels.data.slice();
    applyBitmapOptics(expected, raster.width, raster.height, settings.optics);
    applyBitmapCalibration(expected, settings.calibration);
    applyBitmapMixer(expected, settings.mixer);
    applyBitmapCurves(expected, settings.curves);
    applyBitmapGrading(expected, settings.grading);
    applyBitmapDetails(expected, raster.width, raster.height, settings.details);
    applyBitmapEffects(expected, raster.width, raster.height, settings);
    const actual = effectsContext.getImageData(0, 0, raster.width, raster.height).data;
    for (let i = 0; i < actual.length; i++)
      metrics.maxBitmapChannelError = Math.max(
        metrics.maxBitmapChannelError,
        Math.abs(actual[i] - expected[i]),
      );
    metrics.bitmapParityCases++;
  }
  disposeBitmapEffects(effectsCanvas);
  if (metrics.maxBitmapChannelError > 2)
    throw new Error(`Bitmap GPU/CPU effects differ: ${metrics.maxBitmapChannelError}`);
  Object.defineProperty(globalThis, "isTauri", { value: true, configurable: true });
  mockConvertFileSrc("macos");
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
        { id: "raster", assetId: "raster", name: "灰阶测试.png" },
      ],
    },
  ];
  mockIPC(async (command, payload) => {
    if (command === "load_workspace") return catalog;
    if (command === "save_workspace") return;
    if (command === "load_photo") {
      if (!payload || !("id" in payload)) throw new Error("Missing photo ID");
      const id = payload.id;
      return {
        id,
        name: catalog[0].photos.find((p) => p.id === id)?.name,
        originalPath: "/test.CR3",
        previewPath: "/thumbnail.png",
        previewKind: "none",
        byteLength: bytes.byteLength,
        isRaw: true,
        metadataStatus: "ready",
        metadata: { make: "Canon", model: "EOS R6" },
      };
    }
    if (command === "prepare_raw_photo") {
      metrics.prepare++;
      report();
      const delay = Number(new URLSearchParams(location.search).get("decodeDelay")) || 0;
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      return {
        engineVersion: 1,
        width: nativeDetailInfo?.width ?? image.width,
        height: nativeDetailInfo?.height ?? image.height,
        previewWidth: image.width,
        previewHeight: image.height,
        camera: "Canon",
        warnings: ["此照片使用基础相机色彩配置，颜色可能与相机直出不同"],
        fragmentShader,
        whiteBalance,
      };
    }
    if (command === "load_raw_detail_pixels") {
      if (!payload || !("centerX" in payload) || !("centerY" in payload))
        throw new Error("Missing detail coordinates");
      metrics.detailRequests++;
      metrics.detailPoint = [Number(payload.centerX), Number(payload.centerY)];
      report();
      const delay = Math.min(
        5000,
        Math.max(0, Number(new URLSearchParams(location.search).get("detailDelay")) || 0),
      );
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (nativeDetail) {
        (payload as { onPixels: Channel<ArrayBuffer> }).onPixels.onmessage(nativeDetail);
        return;
      }
      const buffer = new ArrayBuffer(32 + image.pixels.byteLength),
        h = new DataView(buffer);
      [0x31445752, image.width, image.height, 3, 0, 0, image.width, image.height].forEach((v, i) =>
        h.setUint32(i * 4, v, true),
      );
      new Float32Array(buffer, 32).set(image.pixels);
      (payload as { onPixels: Channel<ArrayBuffer> }).onPixels.onmessage(buffer);
      return;
    }
    if (command === "load_raw_preview_pixels") {
      metrics.pixelTransfers++;
      report();
      (payload as { onPixels: Channel<ArrayBuffer> }).onPixels.onmessage(bytes);
      return;
    }
    if (command === "render_raw_preview") {
      metrics.pngRenders++;
      report();
      throw new Error("Unexpected native PNG render on GPU path");
    }
    throw new Error(`Unexpected command: ${command}`);
  });
  function EditorHarness() {
    const {
      projects,
      ready,
      updatePhotoAdjustments,
      updatePhotoAgentParameters,
      updatePhotoParameters,
      initializePhoto,
      editHistories,
      undoPhotoEdit,
      redoPhotoEdit,
      resetPhotoEdit,
    } = useProjects();
    const [activePhotoId, setActivePhotoId] = useState("test");
    const photos = useMemo(
      () =>
        (projects.find((project) => project.id === "isolation-test")?.photos ?? []).map((photo) =>
          photo.id === "raster"
            ? {
                ...photo,
                isRaw: false,
                previewUrl: rasterUrl,
                thumbnailUrl: rasterUrl,
                metadata: {},
              }
            : { ...photo, previewUrl: rasterUrl, thumbnailUrl: rasterUrl },
        ),
      [projects],
    );
    const adjustments = photos.find((photo) => photo.id === activePhotoId)?.adjustments;
    const history = editHistories[activePhotoId];
    useEffect(() => {
      const frame = requestAnimationFrame(() => {
        metrics.lastFrameMs = editAt ? Math.round((performance.now() - editAt) * 10) / 10 : 0;
        metrics.undoDepth = history?.past.length ?? 0;
        metrics.redoDepth = history?.future.length ?? 0;
        metrics.frameHashes = Array.from(document.querySelectorAll("canvas")).map((canvas) => {
          const snapshot = document.createElement("canvas");
          snapshot.width = canvas.width;
          snapshot.height = canvas.height;
          const context = snapshot.getContext("2d")!;
          context.drawImage(canvas, 0, 0);
          const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
          let hash = 2166136261;
          for (const value of data) hash = Math.imul(hash ^ value, 16777619);
          return hash >>> 0;
        });
        const preview = document.querySelector<HTMLCanvasElement>(
          '[aria-label="当前编辑照片"] canvas, canvas[aria-label="当前编辑照片"]',
        );
        if (activePhotoId === "raster" && preview?.width === raster.width) {
          const expectedCanvas = document.createElement("canvas");
          expectedCanvas.width = raster.width;
          expectedCanvas.height = raster.height;
          const expectedContext = expectedCanvas.getContext("2d")!;
          drawBitmapAdjustments(expectedContext, raster, adjustments);
          const expected = expectedContext.getImageData(0, 0, raster.width, raster.height).data;
          const actual = preview
            .getContext("2d")!
            .getImageData(0, 0, raster.width, raster.height).data;
          metrics.bitmapExportError = 0;
          for (let i = 0; i < actual.length; i++)
            metrics.bitmapExportError = Math.max(
              metrics.bitmapExportError,
              Math.abs(actual[i] - expected[i]),
            );
          metrics.bitmapSamples = [0.05, 0.25, 0.5, 0.75, 0.95].map(
            (x) =>
              actual[
                (Math.floor(raster.height / 2) * raster.width + Math.floor(raster.width * x)) * 4
              ],
          );
        }
        report();
      });
      return () => cancelAnimationFrame(frame);
    }, [adjustments, activePhotoId, history]);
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
          editorActions={{
            canUndo: Boolean(history?.past.length),
            canRedo: Boolean(history?.future.length),
            canReset: Boolean(history?.past.length),
            canExport: false,
            onUndo: () => undoPhotoEdit("isolation-test", activePhotoId),
            onRedo: () => redoPhotoEdit("isolation-test", activePhotoId),
            onReset: () => resetPhotoEdit("isolation-test", activePhotoId),
            onExport: () => {},
          }}
          onInitializePhoto={(photoId, info) => initializePhoto("isolation-test", photoId, info)}
          onAgentChanges={(photoId, changes, baseValues) =>
            updatePhotoAgentParameters("isolation-test", photoId, changes, baseValues)
          }
          onParametersChange={(photoId, state) => {
            editAt = performance.now();
            metrics.edits++;
            report();
            updatePhotoParameters("isolation-test", photoId, state);
          }}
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
