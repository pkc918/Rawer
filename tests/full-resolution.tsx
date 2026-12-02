import { renderRetouch, RetouchPreview } from "@/features/editor/retouch-renderer";
import type { RetouchStroke } from "@/features/editor/retouch";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockConvertFileSrc } from "@tauri-apps/api/mocks";
import type { Channel } from "@tauri-apps/api/core";
import { EditorCanvas } from "@/components/editor/EditorCanvas";
import { BitmapPreviewRenderer } from "@/features/editor/bitmap-preview-renderer";
import { RawPreviewRenderer } from "@/features/editor/raw-preview-renderer";
import { LensBlurPreview } from "@/features/editor/lens-blur-preview";
import { resolveLensBlur } from "@/features/editor/lens-blur";
import { defaultAdjustments } from "@/features/editor/editor-state";
import { useRawPreview } from "@/features/editor/use-raw-preview";
import { useBitmapPreview } from "@/features/editor/use-bitmap-preview";
import type { ProjectPhoto } from "@/features/projects/types";
import shader from "../src-tauri/crates/rawer-engine/src/preview.frag?raw";
import "@/App.css";

const width = 2048,
  height = 128;
const result = document.querySelector("#result")!;
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function pixels(canvas: HTMLCanvasElement) {
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const context = copy.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(canvas, 0, 0);
  return context.getImageData(0, 0, copy.width, copy.height).data;
}
const equal = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

try {
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const context = source.getContext("2d")!;
  for (let x = 0; x < width; x++) {
    context.fillStyle = x % 2 ? "white" : "black";
    context.fillRect(x, 0, 1, height);
  }
  const original = pixels(source);
  const bitmapUrl = source.toDataURL("image/png");
  const image = new Image();
  image.src = bitmapUrl;
  await image.decode();
  const bitmapRenderer = new BitmapPreviewRenderer();
  let frame = bitmapRenderer.render(image, defaultAdjustments);
  check(frame.canvas.width === width && frame.canvas.height === height, "Bitmap was resized");
  check(equal(pixels(frame.canvas), original), "Bitmap lost one-pixel detail");
  for (let i = 0; i < 12; i++)
    bitmapRenderer.render(image, { ...defaultAdjustments, exposure: i % 2 ? -1 : 1 });
  frame = bitmapRenderer.render(image, defaultAdjustments);
  check(equal(pixels(frame.canvas), original), "Bitmap edits accumulated pixel loss");
  bitmapRenderer.dispose();

  const linear = new Float32Array(width * height * 3);
  for (let i = 0; i < linear.length; i++) linear[i] = Math.floor(i / 3) % 2 ? 0.5 : 0.1;
  const retouch = new RetouchPreview();
  const firstStroke: RetouchStroke = {
    mode: "remove",
    radius: 0.05,
    points: [
      { x: 0.32, y: 0.08 },
      { x: 0.35, y: 0.12 },
    ],
    feather: 0.35,
    opacity: 1,
  };
  const secondStroke: RetouchStroke = {
    ...firstStroke,
    mode: "clone",
    points: [{ x: 0.98, y: 0.05 }],
    offset: { x: 0.022, y: -0.03 },
  };
  const retouched = (strokes: RetouchStroke[]) =>
    retouch.render(source, { ...defaultAdjustments, retouch: { enabled: true, strokes } });
  const expected = document.createElement("canvas");
  expected.width = width;
  expected.height = height;
  const expectedContext = expected.getContext("2d", { willReadFrequently: true })!;
  function verifyRetouch(strokes: RetouchStroke[]) {
    expectedContext.drawImage(source, 0, 0);
    renderRetouch(expectedContext, strokes);
    const preview = retouched(strokes);
    check(preview.width === width && preview.height === height, "Retouch resized the source");
    check(
      equal(pixels(preview), pixels(expected)),
      "The incremental retouch preview differs from export",
    );
  }
  verifyRetouch([firstStroke]);
  verifyRetouch([firstStroke, secondStroke]);
  retouch.invalidate();
  verifyRetouch([firstStroke, secondStroke]);
  verifyRetouch([firstStroke]);
  check(equal(pixels(retouched([])), original), "Retouch modified the developed source");
  retouch.dispose();

  const beforeLinear = linear.slice();
  const rawRenderer = new RawPreviewRenderer({ width, height, pixels: linear }, shader);
  const neutral = pixels(rawRenderer.render(defaultAdjustments).canvas);
  check(Math.abs(neutral[0] - neutral[4]) > 50, "RAW one-pixel detail was averaged");
  for (let i = 0; i < 12; i++)
    rawRenderer.render({ ...defaultAdjustments, exposure: i % 2 ? -2 : 2 });
  // Exercise lazy full-size processing buffers, then return to neutral.
  rawRenderer.render({ ...defaultAdjustments, clarity: 10 });
  check(
    equal(pixels(rawRenderer.render(defaultAdjustments).canvas), neutral),
    "RAW edits accumulated pixel loss",
  );
  check(
    linear.every((v, i) => v === beforeLinear[i]),
    "RAW source pixels were mutated",
  );
  rawRenderer.dispose();

  const systemRenderer = new RawPreviewRenderer(
    { width: 1, height: 1, pixels: new Float32Array([0.9, 0.9, 0.9]) },
    shader,
    undefined,
    true,
  );
  const systemBaseline = pixels(systemRenderer.render(defaultAdjustments).canvas);
  check(Math.abs(systemBaseline[0] - 243) <= 1, "System view received a second tone mapping");
  const systemEdited = pixels(
    systemRenderer.render({
      ...defaultAdjustments,
      exposure: 2,
      temperatureKelvin: 6000,
      tint: 50,
      highlights: -80,
      contrast: 100,
    }).canvas,
  );
  check(equal(systemBaseline, systemEdited), "Primary RAW controls were applied twice");
  systemRenderer.dispose();

  const standardRenderer = new RawPreviewRenderer(
    { width: 1, height: 1, pixels: new Float32Array([0.18, 0.18, 0.18]) },
    shader,
  );
  check(
    Math.abs(pixels(standardRenderer.render(defaultAdjustments).canvas)[0] - 118) <= 1,
    "RAW defaults must use standard sRGB display conversion",
  );
  standardRenderer.dispose();

  const blur = new LensBlurPreview();
  const settings = resolveLensBlur({ enabled: true, amount: 20 });
  const finished = pixels(blur.render(source, settings));
  const interactive = blur.render(source, settings, { lensBlurInteractive: true });
  check(
    interactive.width === width && interactive.height === height,
    "Interactive blur resized the source",
  );
  check(equal(pixels(interactive), finished), "Interactive blur reduced image quality");
  check(equal(pixels(source), original), "Blur modified the next edit's source");
  blur.dispose();

  Object.defineProperty(globalThis, "isTauri", { value: true, configurable: true });
  mockConvertFileSrc("macos");
  const packet = new ArrayBuffer(16 + linear.byteLength);
  const header = new DataView(packet);
  [0x31525752, width, height, 3].forEach((v, i) => header.setUint32(i * 4, v, true));
  new Float32Array(packet, 16).set(linear);
  mockIPC((command, payload) => {
    if (command === "prepare_raw_photo")
      return {
        engineVersion: 1,
        width,
        height,
        previewWidth: width,
        previewHeight: height,
        camera: "Test",
        warnings: [],
        fragmentShader: shader,
      };
    if (command === "load_raw_preview_pixels") {
      (payload as { onPixels: Channel<ArrayBuffer> }).onPixels.onmessage(packet);
      return;
    }
    throw new Error(`Unexpected IPC: ${command}`);
  });
  function Harness() {
    const [raw, setRaw] = useState(true);
    const [values, setValues] = useState(defaultAdjustments);
    const [zoom, setZoom] = useState(0);
    const photo: ProjectPhoto = {
      id: raw ? "raw" : "bitmap",
      assetId: raw ? "raw" : undefined,
      name: raw ? "original.DNG" : "original.png",
      isRaw: raw,
      previewUrl: raw ? undefined : bitmapUrl,
      adjustments: values,
    };
    const rawPreview = useRawPreview(photo, false);
    const bitmapFrame = useBitmapPreview(photo);
    return (
      <>
        <button id="raw" onClick={() => setRaw(true)}>
          RAW
        </button>
        <button id="bitmap" onClick={() => setRaw(false)}>
          Bitmap
        </button>
        <button id="edit" onClick={() => setValues({ ...defaultAdjustments, exposure: 1 })}>
          Edit
        </button>
        <button id="reset" onClick={() => setValues(defaultAdjustments)}>
          Reset
        </button>
        <output id="zoom">{zoom}</output>
        <div style={{ display: "flex", height: 600 }}>
          <EditorCanvas
            key={photo.id}
            photo={rawPreview.photo ?? photo}
            frame={rawPreview.frame ?? bitmapFrame}
            adjustments={values}
            loadingMessage={rawPreview.loadingMessage}
            errorMessage={rawPreview.error}
            onZoomChange={setZoom}
          />
        </div>
      </>
    );
  }
  createRoot(document.getElementById("root")!).render(<Harness />);
  result.textContent = JSON.stringify({
    passed: true,
    dimensions: [width, height],
    bitmapExactPixels: true,
    rawExactReset: true,
    editsPerFormat: 12,
    interactiveBlurExact: true,
    sourcesUnchanged: true,
    systemViewExact: true,
    standardDisplayExact: true,
  });
} catch (error) {
  result.textContent = `FAIL: ${String(error)}`;
}
