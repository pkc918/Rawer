import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockConvertFileSrc } from "@tauri-apps/api/mocks";
import type { Channel } from "@tauri-apps/api/core";
import { EditorPage } from "@/components/editor/EditorPage";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useProjects } from "@/features/projects/use-projects";
import { createPhotoEditorState } from "@/features/editor/editor-parameters";
import {
  createPhotoEditDocument,
  editorComponentKeys,
} from "@/features/editor/photo-edit-document";
import shader from "../src-tauri/crates/rawer-engine/src/preview.frag?raw";
import "@/App.css";

const width = 640,
  height = 400;
const sourceMetadata = new URLSearchParams(location.search).has("sony")
  ? ((await fetch("/tests/fixtures/sony-white-balance.json").then((r) => r.json())) as {
      whiteBalance: import("@/features/editor/white-balance").RawWhiteBalanceCalibration;
      rawParameters: import("@/features/editor/raw-parameters").RawParameters;
    })
  : undefined;
const sourceCoordinates =
  sourceMetadata?.whiteBalance.asShot ??
  (new URLSearchParams(location.search).has("coordinates")
    ? { temperature: 6504, tint: 9.77 }
    : undefined);
const clearOnAttach = new URLSearchParams(location.search).has("clearOnAttach");
let disposed = false;
const originalAppend = Node.prototype.appendChild;
let clearedOnAttach = 0;
if (clearOnAttach) {
  const append = originalAppend;
  Node.prototype.appendChild = function <T extends Node>(child: T): T {
    const result = append.call(this, child) as T;
    if (
      this instanceof HTMLElement &&
      this.getAttribute("aria-label") === "当前编辑照片" &&
      child instanceof HTMLCanvasElement
    ) {
      const gl = child.getContext("webgl2");
      if (gl) {
        // Reproduce a WebView/compositor dropping a detached canvas's first buffer.
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        clearedOnAttach++;
      }
    }
    return result;
  };
}
const bytes = new ArrayBuffer(16 + width * height * 12);
new Uint32Array(bytes, 0, 4).set([0x31525752, width, height, 3]);
const pixels = new Float32Array(bytes, 16);
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 3;
    pixels[i] = 0.05 + (0.2 * x) / width;
    pixels[i + 1] = 0.05 + (0.2 * y) / height;
    pixels[i + 2] = 0.12;
  }
const embedded = document.createElement("canvas");
embedded.width = width / 2;
embedded.height = new URLSearchParams(location.search).has("differentAspect")
  ? height * 0.6
  : height / 2;
const context = embedded.getContext("2d")!;
context.fillStyle = "#635f8a";
context.fillRect(0, 0, embedded.width, embedded.height);
const thumbnail = embedded.toDataURL();
const photo = { id: "opening-photo", assetId: "opening-photo", name: "opening.ARW", isRaw: true };
let saved = createPhotoEditDocument(photo);
saved.editorState.values.light.exposure = 0.7;
saved.editorState.values.color.vibrance = 15;
let releaseDecode!: () => void;
const decodeGate = new Promise<void>((resolve) => {
  releaseDecode = resolve;
});
let prepares = 0,
  transfers = 0,
  saves = 0,
  nativeRenders = 0;
let recoveryPixels: ArrayBuffer | undefined;
mockConvertFileSrc("asset");
Object.defineProperty(globalThis, "isTauri", { value: true, configurable: true });
mockIPC(async (command, payload) => {
  if (command === "load_workspace")
    return [
      {
        id: "opening-project",
        name: "test",
        createdAt: "now",
        updatedAt: "now",
        photos: [{ ...photo, adjustments: { exposure: -2, contrast: 0, saturation: 0 } }],
      },
    ];
  if (command === "load_photo")
    return {
      id: photo.id,
      name: photo.name,
      originalPath: "/fixture/opening.ARW",
      previewPath: "/thumbnail.jpg",
      byteLength: bytes.byteLength,
      previewKind: "embedded",
      isRaw: true,
      metadataStatus: "ready",
      metadata: { width, height },
      editDocument: saved,
    };
  if (command === "save_workspace") {
    if (!payload || !("projects" in payload)) throw new Error("Missing workspace projects");
    const projects = payload.projects as ReturnType<typeof useProjects>["projects"];
    const state = projects[0].photos[0].editorState;
    if (state) {
      saved = JSON.parse(JSON.stringify({ version: 1, editorState: state }));
      saves++;
    }
    return;
  }
  if (command === "prepare_raw_photo") {
    prepares++;
    await decodeGate;
    return {
      engineVersion: 1,
      width,
      height,
      previewWidth: width,
      previewHeight: height,
      camera: "fixture",
      warnings: [],
      fragmentShader: shader,
      rawParameters: sourceMetadata?.rawParameters,
      whiteBalance: {
        asShot: sourceCoordinates,
        cameraToWorking: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        xyzToCamera: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        asShotGains: [1, 1, 1],
        ...sourceMetadata?.whiteBalance,
      },
    };
  }
  if (command === "load_raw_preview_pixels") {
    transfers++;
    (payload as { onPixels: Channel<ArrayBuffer> }).onPixels.onmessage(bytes);
    return;
  }
  if (command === "render_raw_preview" && recoveryPixels) {
    nativeRenders++;
    (payload as { onPixels: Channel<ArrayBuffer> }).onPixels.onmessage(recoveryPixels);
    return;
  }
  throw new Error(`Unexpected command ${command}`);
});
let current: ReturnType<typeof useProjects> | undefined;
let restart: (() => void) | undefined;
function Session() {
  const library = useProjects();
  current = library;
  if (!library.ready) return <p>Loading</p>;
  return (
    <TooltipProvider>
      <EditorPage
        photos={library.projects[0].photos.map((item) => ({
          ...item,
          previewUrl: thumbnail,
          thumbnailUrl: thumbnail,
        }))}
        activePhotoId={photo.id}
        onSelect={() => {}}
        onBack={() => {}}
        onInitializePhoto={(id, info) => library.initializePhoto("opening-project", id, info)}
        onParametersChange={(id, state) =>
          library.updatePhotoParameters("opening-project", id, state)
        }
        onAgentChanges={(id, changes, baseValues) =>
          library.updatePhotoAgentParameters("opening-project", id, changes, baseValues)
        }
        onAdjustmentsChange={(id, values) =>
          library.updatePhotoAdjustments("opening-project", id, values)
        }
      />
    </TooltipProvider>
  );
}
function App() {
  const [generation, setGeneration] = useState(0);
  restart = () => {
    current = undefined;
    setGeneration((value) => value + 1);
  };
  return <Session key={generation} />;
}
const tick = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const wait = async (condition: () => unknown, message: string) => {
  const start = performance.now();
  while (!condition()) {
    if (disposed) throw new Error("Regression page reloaded");
    if (performance.now() - start > 10_000) throw new Error(message);
    await tick();
  }
};
const check = (value: unknown, message: string) => {
  if (!value) throw new Error(message);
};
const canvas = () =>
  document.querySelector<HTMLCanvasElement>('[aria-label="当前编辑照片"] canvas');
const hash = () => {
  const source = canvas() ?? document.querySelector<HTMLImageElement>('img[alt="当前编辑照片"]');
  check(source, "The rendered image disappeared before pixel comparison");
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const c = output.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(source!, 0, 0);
  const rgba = c.getImageData(0, 0, width, height).data;
  check(
    rgba.some((value, index) => index % 4 !== 3 && value > 0),
    "Developed canvas is blank after replacing the preview image",
  );
  let value = 2166136261;
  for (const byte of rgba) value = Math.imul(value ^ byte, 16777619);
  return value >>> 0;
};
const thumbnailHash = () => {
  const canvas = document.querySelector<HTMLCanvasElement>(
    '[aria-label="编辑照片：opening.ARW"] canvas',
  );
  if (
    !canvas ||
    canvas.width <= 1 ||
    canvas.getBoundingClientRect().width <= 0 ||
    Number(getComputedStyle(canvas).opacity) < 0.99
  )
    return undefined;
  let value = 2166136261;
  for (const byte of canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data)
    value = Math.imul(value ^ byte, 16777619);
  return value >>> 0;
};
const geometry = () => {
  const sidebar = document.querySelector('[aria-label="编辑侧栏"]')!;
  const histogram = document.querySelector('[aria-label="照片直方图与拍摄信息"]')!;
  const thumbnail = document.querySelector('[aria-label="编辑照片：opening.ARW"]')!;
  return [sidebar, histogram, thumbnail].flatMap((node) => {
    const rect = node.getBoundingClientRect();
    return [rect.x, rect.y, rect.width, rect.height];
  });
};
let layoutShift = 0,
  blankThumbnailFrames = 0,
  baseThumbnailReplaced = false;
const root = createRoot(document.querySelector("#root")!);
root.render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    disposed = true;
    if (clearOnAttach) Node.prototype.appendChild = originalAppend;
    root.unmount();
  });
void (async () => {
  try {
    await wait(() => {
      const viewport = document.querySelector('[aria-label="图片画布"]');
      const image = document.querySelector<HTMLImageElement>(
        '[aria-label="编辑照片：opening.ARW"] img',
      );
      return viewport?.querySelector('[role="status"]') && image?.complete && image.naturalWidth;
    }, "No loading state or filmstrip thumbnail while the RAW decode is pending");
    for (let index = 0; index < 3; index++) {
      await tick();
      check(
        document.querySelector<HTMLImageElement>('img[alt="当前编辑照片"]')?.src === thumbnail &&
          !canvas(),
        "Missing embedded preview while development is pending",
      );
    }
    check(
      current?.projects[0].photos[0].adjustments?.exposure === 0.7,
      "Catalog values overrode the sidecar",
    );
    const baseline = geometry();
    const firstThumbnail = document.querySelector('[aria-label="编辑照片：opening.ARW"] img');
    const layoutCheck = new URLSearchParams(location.search).has("layout");
    let observe = layoutCheck;
    const inspect = () => {
      if (!observe || disposed) return;
      const sample = geometry();
      layoutShift = Math.max(
        layoutShift,
        ...sample.map((value, index) => Math.abs(value - baseline[index])),
      );
      const tile = document.querySelector('[aria-label="编辑照片：opening.ARW"]')!;
      if (tile.querySelector("img") !== firstThumbnail) baseThumbnailReplaced = true;
      const snapshot = tile.querySelector("canvas");
      if (snapshot && Number(getComputedStyle(snapshot).opacity) > 0) {
        const pixel = snapshot
          .getContext("2d")!
          .getImageData(Math.floor(snapshot.width / 2), Math.floor(snapshot.height / 2), 1, 1).data;
        if (!pixel[3] || !(pixel[0] + pixel[1] + pixel[2])) blankThumbnailFrames++;
      }
      requestAnimationFrame(inspect);
    };
    if (layoutCheck) requestAnimationFrame(inspect);
    releaseDecode();
    await wait(
      () => canvas()?.getBoundingClientRect().width,
      "First developed frame was not mounted",
    );
    await tick();
    await tick();
    const initialHash = hash();
    if (layoutCheck) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      observe = false;
      check(layoutShift < 0.5, `Decode changed editor layout by ${layoutShift}px`);
      check(!baseThumbnailReplaced, "The original thumbnail DOM was replaced after decode");
      check(blankThumbnailFrames === 0, `Thumbnail was blank for ${blankThumbnailFrames} frames`);
    }
    await wait(() => thumbnailHash() !== undefined, "The developed thumbnail never became visible");
    const initialThumbnailHash = thumbnailHash();
    check(
      getComputedStyle(document.querySelector('[aria-label="编辑照片：opening.ARW"] img')!)
        .visibility === "hidden",
      "The old preview must not show through transparent edited pixels",
    );
    // Exercise the real RAW controls and GPU pixels, including unset as-shot
    // coordinates. A reset must remove the explicit adjustment, not invent one.
    Array.from(document.querySelectorAll("button"))
      .find((button) => button.textContent === "颜色")!
      .click();
    await tick();
    const slider = (label: string) =>
      document.querySelector<HTMLElement>(`[data-slot="slider"][aria-label="${label}"]`)!;
    for (const [label, key] of [
      ["色温", "temperature"],
      ["色调", "tint"],
    ] as const) {
      const baseline = sourceCoordinates?.[key] ?? null;
      const control = slider(label);
      control
        .querySelector<HTMLElement>('[role="slider"]')!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      await wait(
        () => current!.projects[0].photos[0].editorState!.values.color[key] !== baseline,
        `${label} did not accept a manual edit`,
      );
      await tick();
      await tick();
      check(hash() !== initialHash, `${label} did not affect the displayed pixels`);
      control.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await wait(
        () => current!.projects[0].photos[0].editorState!.values.color[key] === baseline,
        `${label} did not reset to as-shot`,
      );
      await tick();
      await tick();
      check(hash() === initialHash, `${label} reset did not restore the original developed pixels`);
    }
    check(
      current!.projects[0].photos[0].editorState!.values.color.whiteBalance === "as-shot",
      "Resetting both RAW coordinates did not restore as-shot mode",
    );
    check(
      !Array.from(document.querySelectorAll("button")).some(
        (button) => button.textContent === "原照设置" || button.textContent === "自定义",
      ),
      "White balance still requires a mode switch",
    );
    for (const label of ["色温", "色调"])
      slider(label)
        .querySelector<HTMLElement>('[role="slider"]')!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await tick();
    document.querySelector<HTMLButtonElement>('button[aria-label="重置白平衡"]')!.click();
    await tick();
    await tick();
    await tick();
    check(
      hash() === initialHash,
      "The white balance reset button did not restore the developed pixels",
    );
    const state = structuredClone(createPhotoEditorState(current!.projects[0].photos[0]));
    state.values.light.exposure = 1.3;
    state.values.color = {
      ...state.values.color,
      whiteBalance: "custom",
      temperature: 4800,
      tint: 12,
    };
    state.values.mixer.enabled = false;
    state.values.mixer.orange.saturation = -40;
    state.values.calibration.enabled = false;
    state.values.calibration.blueHue = -70;
    state.values.lensBlur.strokes = [
      { mode: "focus", size: 25, feather: 50, points: [{ x: 0.4, y: 0.6 }] },
    ];
    current!.updatePhotoParameters("opening-project", photo.id, state);
    await wait(
      () => saved.editorState.values.light.exposure === 1.3,
      "Latest component edits were not saved",
    );
    await tick();
    await tick();
    const editedHash = hash();
    await wait(
      () => thumbnailHash() !== initialThumbnailHash && thumbnailHash() !== undefined,
      "User edits stopped updating the filmstrip thumbnail",
    );
    check(editedHash !== initialHash, "The user edit did not affect the displayed pixels");
    const expected = JSON.stringify(saved.editorState);
    if (!restart) throw new Error("The editor session is not mounted");
    restart();
    await wait(
      () => current?.ready && canvas() && transfers === 2,
      "Reopening did not render a new session",
    );
    await tick();
    await tick();
    const reopened = current!.projects[0].photos[0];
    check(
      JSON.stringify(reopened.editorState) === expected,
      "Component values changed after reopening",
    );
    check(hash() === editedHash, "Reopening did not reproduce the last rendered pixels");
    if (new URLSearchParams(location.search).has("contextLoss")) {
      const source = canvas()!;
      const recovery = document.createElement("canvas");
      recovery.width = width;
      recovery.height = height;
      recovery.getContext("2d")!.drawImage(source, 0, 0);
      const png = await new Promise<Blob>((resolve, reject) =>
        recovery.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("Cannot prepare native fixture"))),
          "image/png",
        ),
      );
      recoveryPixels = await png.arrayBuffer();
      const extension = source.getContext("webgl2")!.getExtension("WEBGL_lose_context");
      check(extension, "Cannot test GPU context loss on this browser");
      extension!.loseContext();
      await wait(() => {
        const image = document.querySelector<HTMLImageElement>('img[alt="当前编辑照片"]');
        return image?.src.startsWith("blob:") && image.complete && image.naturalWidth === width;
      }, "GPU loss left an empty canvas instead of the native rendered image");
      check(hash() === editedHash, "GPU fallback lost the latest saved image");
    }
    document.querySelector("#result")!.textContent = JSON.stringify({
      passed: true,
      embeddedBeforeDeveloped: true,
      sourceCoordinates: sourceCoordinates ?? null,
      whiteBalanceControlsAffectPixels: true,
      doubleClickRestoresAsShotPixels: true,
      whiteBalanceResetButton: true,
      restoredExposure: reopened.adjustments?.exposure,
      exactReopenedPixels: true,
      componentGroups: editorComponentKeys,
      disabledGroupsPreserved: true,
      depthStrokesPreserved: true,
      prepares,
      transfers,
      saves,
      clearedOnAttach,
      nativeRenders,
      layoutShift,
      blankThumbnailFrames,
      baseThumbnailReplaced,
      thumbnailUpdates: true,
    });
  } catch (error) {
    if (!disposed) document.querySelector("#result")!.textContent = `FAIL: ${error}`;
  }
})();
