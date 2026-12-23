import { Profiler, useState } from "react";
import { createRoot } from "react-dom/client";
import { EditorPage } from "../src/components/editor/EditorPage";
import { TooltipProvider } from "../src/components/ui/tooltip";
import {
  createPhotoEditHistory,
  photoEditHistoryReducer,
} from "../src/features/editor/photo-edit-history";
import { defaultAdjustments } from "../src/features/editor/editor-state";
import { MaskPreview } from "../src/features/editor/mask-renderer";
import type { PhotoAdjustments } from "../src/features/projects/types";
import "../src/App.css";

const source = document.createElement("canvas");
source.width = 2400;
source.height = 1600;
const context = source.getContext("2d")!;
const gradient = context.createLinearGradient(0, 0, 2400, 1600);
gradient.addColorStop(0, "#1f4d3a");
gradient.addColorStop(0.5, "#b77843");
gradient.addColorStop(1, "#d6c39c");
context.fillStyle = gradient;
context.fillRect(0, 0, 2400, 1600);
for (let y = 80; y < 1600; y += 160)
  for (let x = 80; x < 2400; x += 160) {
    context.fillStyle = "#fbdf8e";
    context.beginPath();
    context.arc(x, y, 22, 0, Math.PI * 2);
    context.fill();
  }
const previewUrl = source.toDataURL();

const initial: PhotoAdjustments = { ...defaultAdjustments };
let commits = 0;
let renders = 0;
let latest: PhotoAdjustments = initial;
let maskRenderMs = 0;
let maskRenderCalls = 0;
const commitCount = () => commits;
const originalMaskRender = MaskPreview.prototype.render;
MaskPreview.prototype.render = function (
  this: MaskPreview,
  ...args: Parameters<MaskPreview["render"]>
) {
  const start = performance.now();
  const result = originalMaskRender.apply(this, args);
  maskRenderMs += performance.now() - start;
  maskRenderCalls++;
  return result;
};
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const settle = async () => {
  await frame();
  await frame();
  await frame();
};
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
function button(name: string) {
  const result = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.getAttribute("aria-label") === name || item.textContent?.trim() === name,
  );
  if (!result) throw new Error(`Missing control: ${name}`);
  return result;
}
function clickControl(name: string) {
  const control = button(name);
  control.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 7, isPrimary: true }),
  );
  control.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  control.dispatchEvent(
    new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 7, isPrimary: true }),
  );
  control.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }));
  control.click();
}
function setInput(label: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!input) throw new Error(`Missing input: ${label}`);
  input.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.blur();
}

async function run() {
  const report = document.querySelector("#report")!;
  report.textContent = "Running mask editing regression…";
  try {
    clickControl("蒙版");
    await settle();
    clickControl("画笔");
    await settle();
    const surface = document.querySelector<HTMLElement>('[aria-label="图片画布"]')!;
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
    async function stroke(y: number) {
      move("pointerdown", 0.12, y);
      await settle();
      const gaps: number[] = [];
      let previous = performance.now();
      for (let i = 0; i < 70; i++) {
        move("pointermove", 0.12 + i * 0.009, y + Math.sin(i * 0.18) * 0.07);
        await frame();
        const now = performance.now();
        gaps.push(now - previous);
        previous = now;
      }
      const commitStart = performance.now();
      move("pointerup", 0.75, y);
      const dispatchMs = performance.now() - commitStart;
      const postFrames: number[] = [];
      let postPrevious = performance.now();
      for (let i = 0; i < 12; i++) {
        await frame();
        const now = performance.now();
        postFrames.push(now - postPrevious);
        postPrevious = now;
      }
      const postWindowMs = performance.now() - commitStart;
      return { gaps, postWindowMs, dispatchMs, postFrames };
    }

    await stroke(0.35);
    assert(latest.masks?.items.length === 1, "The first stroke did not create a mask");
    assert(commitCount() === 1, `Expected one commit after creation, got ${commitCount()}`);
    setInput("局部曝光数值", "1.2");
    await settle();
    assert(latest.masks?.items[0]?.adjustments.exposure === 1.2, "Mask exposure was not updated");
    const beforeEdit = renders;
    maskRenderMs = 0;
    maskRenderCalls = 0;
    const first = await stroke(0.55);
    const editRenders = renders - beforeEdit;
    assert(latest.masks!.items[0]!.components.length === 2, "The edit stroke was not appended");
    assert(commitCount() === 3, `Expected two commits for the edit path, got ${commitCount()}`);
    const firstSorted = first.gaps.slice().sort((a, b) => a - b);
    report.textContent = JSON.stringify(
      {
        passed: true,
        imageSize: [2400, 1600],
        editStrokeReactRenders: editRenders,
        maskRenderCalls,
        maskRenderMs: Number(maskRenderMs.toFixed(1)),
        frameMedianMs: Number(firstSorted[Math.floor(firstSorted.length / 2)].toFixed(1)),
        frameP95Ms: Number(firstSorted[Math.floor(firstSorted.length * 0.95)].toFixed(1)),
        frameMaxMs: Number(firstSorted.at(-1)!.toFixed(1)),
        postWindowMs: Number(first.postWindowMs.toFixed(1)),
        dispatchMs: Number(first.dispatchMs.toFixed(1)),
        postFrames: first.postFrames.map((ms) => Number(ms.toFixed(1))),
        previewSize: (() => {
          const canvas = document.querySelector<HTMLCanvasElement>(
            '[aria-label="当前编辑照片"] canvas',
          );
          return canvas ? [canvas.width, canvas.height] : undefined;
        })(),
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
    id: "mask-fixture",
    name: "mask-test.png",
    previewUrl,
    adjustments: history.present,
  };
  return (
    <TooltipProvider>
      <div style={{ display: "flex", height: "100vh", flexDirection: "column" }}>
        <button onClick={() => void run()}>Run mask regression</button>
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
                canUndo: Boolean(history.past.length),
                canRedo: Boolean(history.future.length),
                canReset: true,
                canExport: false,
                onUndo: () => {},
                onRedo: () => {},
                onReset: () => {},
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
