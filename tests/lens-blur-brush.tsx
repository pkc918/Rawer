import { Profiler, useState } from "react";
import { createRoot } from "react-dom/client";
import { EditorPage } from "../src/components/editor/EditorPage";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { resolveLensBlur, type DepthStroke } from "../src/features/editor/lens-blur";
import {
  createPhotoEditHistory,
  photoEditHistoryReducer,
} from "../src/features/editor/photo-edit-history";
import { LensBlurPreview } from "../src/features/editor/lens-blur-preview";
import { BitmapPreviewRenderer } from "../src/features/editor/bitmap-preview-renderer";
import { defaultAdjustments } from "../src/features/editor/editor-state";
import type { PhotoAdjustments } from "../src/features/projects/types";
import "../src/App.css";

const source = document.createElement("canvas");
source.width = 1600;
source.height = 1000;
const context = source.getContext("2d")!;
context.fillStyle = "#295d46";
context.fillRect(0, 0, 1600, 1000);
for (let y = 60; y < 1000; y += 120)
  for (let x = 60; x < 1600; x += 120) {
    context.fillStyle = "#fbdf8e";
    context.beginPath();
    context.arc(x, y, 15, 0, Math.PI * 2);
    context.fill();
  }
context.fillStyle = "#b77843";
context.beginPath();
context.ellipse(800, 500, 180, 300, 0, 0, Math.PI * 2);
context.fill();
const strokes: DepthStroke[] = Array.from({ length: 40 }, (_, s) => ({
  mode: s % 2 ? "focus" : "blur",
  size: 20,
  feather: 70,
  points: Array.from({ length: 64 }, (_, i) => ({
    x: 0.1 + i * 0.012,
    y: 0.1 + (s % 8) * 0.1 + Math.sin(i * 0.1) * 0.02,
  })),
}));
const initial: PhotoAdjustments = {
  ...defaultAdjustments,
  lensBlur: resolveLensBlur({ enabled: true, amount: 70, strokes }),
};
let commits = 0,
  renders = 0,
  latest: PhotoAdjustments = initial;
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const settle = async () => {
  await frame();
  await frame();
  await frame();
};
function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}
function button(name: string) {
  const result = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.getAttribute("aria-label") === name || item.textContent?.trim() === name,
  );
  if (!result) throw new Error(`Missing control: ${name}`);
  return result;
}
async function run() {
  const report = document.querySelector("#report")!;
  report.textContent = "Running brush regression…";
  try {
    button("镜头模糊").click();
    await settle();
    button("涂抹模糊").click();
    await settle();
    const surface = document.querySelector<HTMLElement>('[aria-label="图片画布"]')!;
    // Synthetic PointerEvents do not own a browser pointer, so capture is stubbed
    // only in this harness. Production capture/dragging is unchanged.
    surface.setPointerCapture = () => {};
    surface.hasPointerCapture = () => false;
    surface.releasePointerCapture = () => {};
    const bounds = () =>
      document
        .querySelector<HTMLCanvasElement>('[aria-label="当前编辑照片"]')!
        .getBoundingClientRect();
    function move(type: string, x: number, y: number) {
      const rect = bounds();
      surface.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: "mouse",
          pointerId: 42,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: rect.left + rect.width * x,
          clientY: rect.top + rect.height * y,
        }),
      );
    }
    const beforeRenders = renders;
    let cursorError = 0;
    for (let i = 0; i < 100; i++) {
      const x = 0.1 + i * 0.004;
      move("pointermove", x, 0.4);
      const cursor = surface.querySelector<HTMLElement>("[data-brush-cursor]")!;
      const rect = cursor.getBoundingClientRect(),
        image = bounds();
      cursorError = Math.max(
        cursorError,
        Math.abs(rect.left + rect.width / 2 - image.left - x * image.width),
        Math.abs(rect.top + rect.height / 2 - image.top - 0.4 * image.height),
      );
    }
    await settle();
    const hoverRenders = renders - beforeRenders;
    assert(hoverRenders === 0, `Brush hover rerendered the editor ${hoverRenders} times`);
    assert(cursorError < 1, `Brush cursor lagged by ${cursorError}px`);
    move("pointerdown", 0.15, 0.45);
    await settle();
    const gaps: number[] = [];
    let previous = performance.now();
    for (let i = 0; i < 60; i++) {
      move("pointermove", 0.15 + i * 0.008, 0.45 + Math.sin(i * 0.15) * 0.08);
      await frame();
      const now = performance.now();
      gaps.push(now - previous);
      previous = now;
    }
    const final = { x: 0.63, y: 0.43 };
    move("pointerup", final.x, final.y);
    await settle();
    assert(commits === 1, `Expected one history entry, got ${commits}`);
    assert(latest.lensBlur!.strokes.length === 41, "Stroke was not committed");
    const path = latest.lensBlur!.strokes.at(-1)!.points,
      tail = path.at(-1)!;
    assert(
      Math.abs(tail.x - final.x) < 1e-6 && Math.abs(tail.y - final.y) < 1e-6,
      "Final pointer position was lost",
    );
    const canvas = surface.querySelector<HTMLCanvasElement>('[aria-label="当前编辑照片"]')!;
    assert(
      canvas.width === 1600 && canvas.height === 1000,
      "Working preview changed image geometry",
    );
    button("撤销编辑").click();
    await settle();
    assert(latest.lensBlur!.strokes.length === 40, "Undo did not remove the whole stroke");
    button("重做编辑").click();
    await settle();
    assert(latest.lensBlur!.strokes.length === 41, "Redo did not restore the stroke");
    move("pointerdown", 0.2, 0.5);
    move("pointermove", 0.5, 0.55);
    surface.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    await settle();
    assert(
      commits === 1 && latest.lensBlur!.strokes.length === 41,
      "A canceled stroke leaked into history",
    );
    const image = new Image();
    image.src = source.toDataURL();
    await image.decode();
    const renderer = new BitmapPreviewRenderer();
    const baseline = renderer.render(image, initial);
    const baselinePixels = baseline.canvas
      .getContext("2d")!
      .getImageData(0, 0, 1600, 1000)
      .data.slice();
    renderer.render(image, latest, 1600, true);
    const restored = renderer
      .render(image, initial)
      .canvas.getContext("2d")!
      .getImageData(0, 0, 1600, 1000).data;
    assert(
      restored.every((value, i) => value === baselinePixels[i]),
      "Full quality was not restored after interactive rendering",
    );
    renderer.dispose();
    const preview = new LensBlurPreview();
    preview.render(source, initial.lensBlur!, { lensBlurInteractive: true });
    const start = performance.now();
    preview.render(source, latest.lensBlur!, { lensBlurInteractive: true });
    const renderMs = performance.now() - start;
    preview.dispose();
    const sorted = gaps.slice().sort((a, b) => a - b);
    report.textContent = JSON.stringify(
      {
        passed: true,
        completedStrokes: 40,
        hoverReactRenders: hoverRenders,
        cursorMaxErrorPx: Number(cursorError.toFixed(3)),
        frameMedianMs: Number(sorted[Math.floor(sorted.length / 2)].toFixed(1)),
        frameP95Ms: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(1)),
        interactiveRenderMs: Number(renderMs.toFixed(1)),
        historyEntries: commits,
        finalPointRetained: true,
        undoRedo: true,
        canceledStrokeDiscarded: true,
        stablePreviewDimensions: [1600, 1000],
        fullQualityRestored: true,
      },
      null,
      2,
    );
  } catch (cause) {
    report.textContent = JSON.stringify(
      {
        passed: false,
        error: String(cause),
        stack: cause instanceof Error ? cause.stack : undefined,
      },
      null,
      2,
    );
  }
}
function Harness() {
  const [history, setHistory] = useState(() => createPhotoEditHistory(initial));
  const photo = {
    id: "brush-fixture",
    name: "brush-test.png",
    previewUrl: source.toDataURL(),
    adjustments: history.present,
  };
  const apply = (type: "undo" | "redo" | "reset") =>
    setHistory((h) => {
      const next = photoEditHistoryReducer(h, { type });
      latest = next.present;
      return next;
    });
  return (
    <TooltipProvider>
      <div style={{ display: "flex", height: "100vh", flexDirection: "column" }}>
        <div style={{ padding: 12, background: "#fff", flexShrink: 0 }}>
          <button onClick={() => void run()}>Run brush regression</button>
          <pre id="report" style={{ fontSize: 12, maxHeight: 300, overflow: "auto" }}>
            Ready: 1600×1000 image, 40 completed strokes.
          </pre>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <Profiler
            id="editor"
            onRender={() => {
              renders++;
            }}
          >
            <EditorPage
              photos={[photo]}
              activePhotoId={photo.id}
              onBack={() => {}}
              onSelect={() => {}}
              onAgentChanges={() => {}}
              onAdjustmentsChange={(_, adjustments) => {
                commits++;
                latest = adjustments;
                setHistory((h) => photoEditHistoryReducer(h, { type: "adjust", adjustments }));
              }}
              editorActions={{
                canUndo: !!history.past.length,
                canRedo: !!history.future.length,
                canReset: true,
                canExport: false,
                onUndo: () => apply("undo"),
                onRedo: () => apply("redo"),
                onReset: () => apply("reset"),
                onExport: () => {},
              }}
            />
          </Profiler>
        </div>
      </div>
    </TooltipProvider>
  );
}
createRoot(document.getElementById("root")!).render(<Harness />);
