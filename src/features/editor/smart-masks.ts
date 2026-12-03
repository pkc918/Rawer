import type { SmartMaskModelRequest } from "./deeplab-model";
import type { Point } from "./canvas-viewport";
import { encodeMaskField } from "./mask-field";
import { refineSkyMask } from "./sky-mask-refinement";
import type { SmartMaskKind, SmartMaskShape } from "./masks";

export type SceneLabels = { width: number; height: number; labels: Uint8Array };
type Region = { label: number; cells: Uint32Array; x: number; y: number };
export type SmartMaskChoice = { label: string; cells: Uint8Array };

type WorkerReply = {
  id: number;
  result?: SceneLabels;
  installed?: true;
  error?: string;
  needsDownload?: true;
};

export class SmartMaskModelRequired extends Error {}

export class SmartMaskSession {
  private worker?: Worker;
  private inflight = new Map<
    number,
    { resolve: (reply: WorkerReply) => void; reject: (error: Error) => void }
  >();
  private sequence = 0;

  async analyze(pixels: ImageData) {
    const reply = await this.request({ type: "analyze", pixels });
    if (!reply.result) throw new Error("智能选区生成失败");
    return reply.result;
  }

  async install() {
    const reply = await this.request({ type: "install" });
    if (!reply.installed) throw new Error("DeepLab 下载失败，请重试");
  }

  private request(request: SmartMaskModelRequest) {
    this.worker ??= new Worker(new URL("./smart-mask-model.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      const job = this.inflight.get(data.id);
      this.inflight.delete(data.id);
      if (data.needsDownload) job?.reject(new SmartMaskModelRequired());
      else if (data.error) job?.reject(new Error(data.error));
      else job?.resolve(data);
    };
    this.worker.onerror = () => this.dispose("无法启动本地分割模型");
    this.worker.onmessageerror = () => this.dispose("无法读取本地分割结果");
    const id = ++this.sequence;
    const worker = this.worker;
    return new Promise<WorkerReply>((resolve, reject) => {
      this.inflight.set(id, { resolve, reject });
      // Keep the caller's pixels available for color sampling.
      try {
        worker.postMessage({ id, ...request });
      } catch (error) {
        this.inflight.delete(id);
        reject(error);
      }
    });
  }

  dispose(message = "智能选区操作已结束") {
    this.worker?.terminate();
    this.worker = undefined;
    for (const job of this.inflight.values()) job.reject(new Error(message));
    this.inflight.clear();
  }
}

// TensorFlow's ADE20K model emits one-based scene classes and zero for background.
const sky = 3;
const person = 13;
const landscapeClasses = [
  { label: "天空", ids: [sky] },
  { label: "植被", ids: [5, 10, 18, 67, 73] },
  { label: "水域", ids: [22, 27, 61, 105, 114, 129] },
  { label: "山地", ids: [17, 35, 69] },
  { label: "自然地面", ids: [14, 30, 47, 92, 95] },
  { label: "建筑", ids: [2, 26, 49, 62, 84] },
  { label: "道路", ids: [8, 12, 52] },
];
const sceneSurfaces = new Set([
  0,
  1,
  4,
  6,
  9,
  ...landscapeClasses.filter(({ label }) => label !== "植被").flatMap(({ ids }) => ids),
]);
const commonSubjects = new Set([person, 21, 77, 81, 84, 91, 103, 104, 126, 127]);
const minimumCells = (scene: SceneLabels) => Math.max(4, Math.round(scene.labels.length * 0.0004));

/** Connected components retain separate instances when they have distinct visible boundaries. */
function connectedRegions(scene: SceneLabels, includes: (label: number) => boolean, seed?: number) {
  const { width, height, labels } = scene;
  const seen = new Uint8Array(labels.length);
  const queue = new Uint32Array(labels.length);
  const output: Region[] = [];
  const scan = (start: number) => {
    const label = labels[start];
    if (seen[start] || !includes(label)) return;
    seen[start] = 1;
    let count = 1,
      sumX = 0,
      sumY = 0;
    queue[0] = start;
    const push = (index: number) => {
      if (!seen[index] && labels[index] === label) {
        seen[index] = 1;
        queue[count++] = index;
      }
    };
    for (let read = 0; read < count; read++) {
      const index = queue[read];
      const x = index % width,
        y = Math.floor(index / width);
      if (x > 0) push(index - 1);
      if (x + 1 < width) push(index + 1);
      if (y > 0) push(index - width);
      if (y + 1 < height) push(index + width);
      sumX += x;
      sumY += y;
    }
    if (count >= minimumCells(scene))
      output.push({
        label,
        cells: queue.slice(0, count),
        x: sumX / count / width,
        y: sumY / count / height,
      });
  };
  if (seed !== undefined) scan(seed);
  else for (let i = 0; i < labels.length; i++) scan(i);
  return output;
}

function regionChoice(scene: SceneLabels, region: Region, label: string, inverted = false) {
  const cells = new Uint8Array(scene.labels.length);
  if (inverted) cells.fill(255);
  for (const index of region.cells) cells[index] = inverted ? 0 : 255;
  return { label, cells };
}

function classesChoice(scene: SceneLabels, ids: number[], label: string) {
  const lookup = new Uint8Array(256);
  for (const id of ids) lookup[id] = 255;
  let count = 0;
  const cells = scene.labels.map((id) => {
    const value = lookup[id];
    if (value) count++;
    return value;
  });
  return count >= minimumCells(scene) ? { cells, label } : undefined;
}

const skyCache = new WeakMap<SceneLabels, SmartMaskChoice>();

function skyChoice(scene: SceneLabels, pixels?: ImageData) {
  const cached = skyCache.get(scene);
  if (cached) return cached;
  const choice = classesChoice(scene, [sky], "天空");
  if (!choice || !pixels) return choice;
  const refined = {
    ...choice,
    cells: refineSkyMask(choice.cells, scene.width, scene.height, pixels),
  };
  skyCache.set(scene, refined);
  return refined;
}

export function smartMaskChoices(
  scene: SceneLabels,
  kind: SmartMaskKind,
  point?: Point,
  pixels?: ImageData,
): SmartMaskChoice[] {
  if (kind === "sky") {
    const found = skyChoice(scene, pixels);
    return found ? [found] : [];
  }
  if (kind === "landscape")
    return landscapeClasses.flatMap(
      ({ ids, label }) =>
        (ids[0] === sky ? skyChoice(scene, pixels) : classesChoice(scene, ids, label)) ?? [],
    );
  if (kind === "people") {
    const regions = connectedRegions(scene, (label) => label === person)
      .sort((a, b) => b.cells.length - a.cells.length)
      .slice(0, 8)
      .sort((a, b) => a.x - b.x);
    return regions.map((region, i) => regionChoice(scene, region, `人物 ${i + 1}`));
  }
  if (kind === "object" && point) {
    const x = Math.min(scene.width - 1, Math.max(0, Math.floor(point.x * scene.width)));
    const y = Math.min(scene.height - 1, Math.max(0, Math.floor(point.y * scene.height)));
    const [region] = connectedRegions(
      scene,
      (label) => label !== 0 && label !== sky,
      y * scene.width + x,
    );
    return region ? [regionChoice(scene, region, "物体")] : [];
  }
  if (kind === "subject" || kind === "background") {
    const candidates = connectedRegions(scene, (label) => !sceneSurfaces.has(label)).filter(
      (region) =>
        region.cells.length >= scene.labels.length * 0.006 &&
        region.cells.length < scene.labels.length * 0.85,
    );
    const score = (region: Region) =>
      (region.cells.length * (commonSubjects.has(region.label) ? 2 : 1)) /
      (1 + 4 * Math.hypot(region.x - 0.5, region.y - 0.5));
    const [subject] = candidates.sort((a, b) => score(b) - score(a));
    return subject
      ? [regionChoice(scene, subject, kind === "subject" ? "主体" : "背景", kind === "background")]
      : [];
  }
  return [];
}

export function smartMaskShape(
  scene: SceneLabels,
  kind: SmartMaskKind,
  choices: SmartMaskChoice[],
): SmartMaskShape {
  const union = new Uint8Array(scene.labels.length);
  for (const { cells } of choices) {
    for (let i = 0; i < union.length; i++) union[i] = Math.max(union[i], cells[i]);
  }
  const label = choices.map(({ label }) => label).join("、");
  return {
    kind: "smart",
    source: kind,
    label,
    field: encodeMaskField(scene.width, scene.height, union),
  };
}
