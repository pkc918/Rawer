import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PreviewImage } from "@/components/editor/PreviewImage";
import { RawPreviewPool } from "@/features/editor/raw-preview-cache";
import {
  RawPreviewRenderer,
  decodePreviewPixels,
  type RawPreviewFrame,
} from "@/features/editor/raw-preview-renderer";
import { useSliderEdit } from "@/features/editor/use-slider-edit";
import { usePhotoAnalysis } from "@/features/editor/use-photo-analysis";
import {
  applyPhotoParameterEdit,
  createPhotoEditorState,
  type ParameterAction,
  type ParameterHistory,
} from "@/features/editor/editor-parameters";
import { engineAdjustments } from "@/features/editor/adjustments";
import type { ProjectPhoto } from "@/features/projects/types";
import shader from "../src-tauri/crates/rawer-engine/src/preview.frag?raw";
const full = new URLSearchParams(location.search).get("full") === "1";
const width = full ? 5000 : 1600,
  height = full ? 4000 : 1000;
const bytes = new ArrayBuffer(16 + width * height * 12);
new Uint32Array(bytes, 0, 4).set([0x31525752, width, height, 3]);
new Float32Array(bytes, 16).fill(0.18);
let draws = 0,
  prepares = 0,
  transfers = 0,
  mainReadbacks = 0,
  analyses = 0;
const originalRead = CanvasRenderingContext2D.prototype.getImageData;
CanvasRenderingContext2D.prototype.getImageData = function (
  ...args: Parameters<typeof originalRead>
) {
  mainReadbacks++;
  return originalRead.apply(this, args);
};
const pool = new RawPreviewPool({
  prepare: async () => {
    prepares++;
    return {
      engineVersion: 1,
      width,
      height,
      previewWidth: width,
      previewHeight: height,
      camera: "performance fixture",
      warnings: [],
      fragmentShader: shader,
    };
  },
  pixels: async () => {
    transfers++;
    return bytes;
  },
  createRenderer: (buffer, info) => {
    const renderer = new RawPreviewRenderer(decodePreviewPixels(buffer), info.fragmentShader);
    return {
      render: (values, options) => {
        draws++;
        return renderer.render(values, options);
      },
      dispose: () => renderer.dispose(),
      estimatedBytes: renderer.estimatedBytes,
    };
  },
});
const resource = pool.acquire("fixture");
const tick = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const check = (value: unknown, message: string) => {
  if (!value) throw new Error(message);
};
function Harness() {
  const [photo, setPhoto] = useState<ProjectPhoto>({
    id: "fixture",
    assetId: "fixture",
    name: "fixture.DNG",
    isRaw: true,
    adjustments: engineAdjustments(),
  });
  const history = useRef<ParameterHistory>(undefined);
  const commits = useRef(0);
  const commit = (_id: string, action: ParameterAction) => {
    commits.current++;
    setPhoto((current) => {
      const next = applyPhotoParameterEdit(current, history.current, action)!;
      history.current = next.history;
      return next.photo;
    });
  };
  const edits = useSliderEdit(
    photo,
    (id, adjustments) => commit(id, { type: "adjust", adjustments }),
    (id, state) => commit(id, { type: "parameters", state }),
  );
  const [frame, setFrame] = useState<RawPreviewFrame>();
  const { analysis } = usePhotoAnalysis(edits.photo, frame);
  useEffect(() => {
    if (analysis) analyses++;
  }, [analysis]);
  useEffect(() => {
    const unsubscribe = resource.subscribe((state) => {
      if (state.error) document.querySelector("#result")!.textContent = `FAIL: ${state.error}`;
      setFrame(state.frame);
    });
    void resource.start();
    return unsubscribe;
  }, []);
  useLayoutEffect(
    () => resource.request(edits.photo?.adjustments, edits.interactive),
    [edits.photo?.adjustments, edits.interactive],
  );
  const api = useRef({ edits, photo });
  api.current = { edits, photo };
  const started = useRef(false);
  useEffect(() => {
    if (!frame || started.current) return;
    started.current = true;
    void (async () => {
      try {
        await sleep(300);
        check(
          document.querySelector("#image")!.contains(frame.canvas),
          "Main view copied rather than mounted the renderer canvas",
        );
        const slider = document.querySelector("#slider")!;
        const pointer = (type: string, id: number) =>
          slider.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: id }));
        const beforeDraws = draws,
          beforeAnalyses = analyses,
          beforeReads = mainReadbacks;
        const intervals: number[] = [];
        pointer("pointerdown", 1);
        let previous = await tick();
        for (let i = 0; i < 120; i++) {
          const now = await tick();
          intervals.push(now - previous);
          previous = now;
          for (let n = 0; n < 10; n++) {
            const state = createPhotoEditorState(api.current.edits.photo!);
            const exposure = (i * 10 + n) / 1200;
            api.current.edits.parameters(photo.id, {
              ...state,
              values: { ...state.values, light: { ...state.values.light, exposure } },
            });
          }
          check(commits.current === 0, "Dragging committed parent state/history before release");
        }
        pointer("pointerup", 1);
        await sleep(250);
        check(
          commits.current === 1 && history.current?.past.length === 1,
          "One drag must create one undo entry",
        );
        check(
          Math.abs(api.current.photo.adjustments!.exposure - 1199 / 1200) < 1e-9,
          "Final pointer value was lost",
        );
        pointer("pointerdown", 2);
        await tick();
        const state = createPhotoEditorState(api.current.edits.photo!);
        api.current.edits.parameters(photo.id, {
          ...state,
          values: { ...state.values, light: { ...state.values.light, exposure: -2 } },
        });
        await tick();
        pointer("pointercancel", 2);
        await tick();
        await tick();
        check(commits.current === 1, "Cancelled drag created an undo entry");
        check(
          api.current.edits.photo?.adjustments?.exposure ===
            api.current.photo.adjustments?.exposure,
          "Cancelled drag did not restore committed pixels",
        );
        check(
          prepares === 1 && transfers === 1,
          "Dragging decoded/transferred original pixels again",
        );
        check(draws - beforeDraws < 140, "Pointer events were not coalesced per frame");
        check(mainReadbacks - beforeReads === 0, "Histogram read pixels on the main thread");
        check(analyses > beforeAnalyses, "Background histogram stopped during dragging");
        const sorted = intervals.slice().sort((a, b) => a - b);
        document.querySelector("#result")!.textContent = JSON.stringify({
          passed: true,
          dimensions: [width, height],
          pointerUpdates: 1200,
          renderedFrames: draws - beforeDraws,
          commits: commits.current,
          undoEntries: history.current!.past.length,
          prepares,
          transfers,
          directCanvas: true,
          mainThreadReadbacks: mainReadbacks - beforeReads,
          histogramUpdates: analyses - beforeAnalyses,
          averageFps: Math.round(1000 / (intervals.reduce((a, b) => a + b, 0) / intervals.length)),
          p95FrameMs: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
          framesOver50ms: intervals.filter((n) => n > 50).length,
        });
      } catch (error) {
        document.querySelector("#result")!.textContent = `FAIL: ${String(error)}`;
      }
    })();
  }, [frame]);
  return (
    <div onPointerDownCapture={edits.begin}>
      <div
        id="slider"
        data-slot="slider"
        role="slider"
        aria-label="test exposure"
        aria-valuemin={-5}
        aria-valuemax={5}
        aria-valuenow={edits.photo?.adjustments?.exposure}
        style={{ height: 20 }}
      >
        Exposure {edits.photo?.adjustments?.exposure}
      </div>
      <div id="image" style={{ width: 800, height: (800 * height) / width }}>
        <PreviewImage
          direct
          frame={frame}
          alt="performance preview"
          style={{ width: "100%", height: "100%" }}
        />
      </div>
      <output>{analysis ? "Histogram ready" : "Loading histogram"}</output>
    </div>
  );
}
createRoot(document.querySelector("#root")!).render(<Harness />);
