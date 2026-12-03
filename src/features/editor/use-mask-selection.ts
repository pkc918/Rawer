import { useEffect, useMemo, useRef, useState } from "react";
import type { DepthMap } from "@rawer/shared";
import type { Point } from "./canvas-viewport";
import { hasCachedDeepLab } from "./deeplab-model";
import { loadDepthMap } from "./depth-map";
import { captureMaskPixels, colorRange, depthRange, luminanceRange } from "./mask-ranges";
import {
  SmartMaskModelRequired,
  SmartMaskSession,
  smartMaskChoices,
  smartMaskShape,
  type SceneLabels,
  type SmartMaskChoice,
} from "./smart-masks";
import type {
  MaskComponent,
  RangeMaskKind,
  RangeMaskShape,
  SmartMaskKind,
  SmartMaskShape,
} from "./masks";
import { smartMaskKinds } from "./masks";

export type FieldTool = RangeMaskKind | SmartMaskKind;
type ModelStatus = "checking" | "missing" | "installing" | "ready";
export type FieldTarget =
  | { action: "new" }
  | { action: "intersect"; maskId: string }
  | { action: "replace"; maskId: string; index: number; component: MaskComponent };

type SelectionRequest = { tool: FieldTool; target: FieldTarget };
type Waiting =
  | { type: "point"; request: SelectionRequest }
  | { type: "depth"; request: SelectionRequest }
  | {
      type: "choices";
      request: SelectionRequest;
      scene: SceneLabels;
      choices: SmartMaskChoice[];
      picked: number[];
    };

const emptyResult: Partial<Record<SmartMaskKind, string>> = {
  people: "未检测到人物",
  sky: "未检测到天空",
  object: "点选位置未识别到物体，请选择照片中的其他位置",
  landscape: "未检测到可用的风景区域",
  subject: "未识别到明显的主体",
  background: "未识别到可分离的背景",
};

export function useMaskSelection({
  active,
  photoId,
  source,
  depthMap,
  onApply,
}: {
  active: boolean;
  photoId?: string;
  source?: HTMLCanvasElement | string;
  depthMap?: DepthMap;
  onApply: (target: FieldTarget, shape: RangeMaskShape | SmartMaskShape) => void;
}) {
  const [waiting, setWaiting] = useState<Waiting>();
  const [working, setWorking] = useState<FieldTool>();
  const [message, setMessage] = useState<string>();
  const [model] = useState(() => new SmartMaskSession());
  const [modelStatus, setModelStatus] = useState<ModelStatus>("checking");
  const [modelError, setModelError] = useState<string>();
  const mounted = useRef(false);
  const job = useRef(0);
  const cache = useRef<{
    photoId: string;
    promise: Promise<{ scene: SceneLabels; pixels: ImageData }>;
  }>(undefined);
  const latest = useRef({ active, photoId, onApply });
  latest.current = { active, photoId, onApply };

  function cancel() {
    job.current++;
    setWaiting(undefined);
    setWorking(undefined);
    setMessage(undefined);
  }

  useEffect(() => {
    cancel();
    return () => {
      job.current++;
    };
  }, [active, photoId]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      model.dispose();
    };
  }, [model]);

  useEffect(() => {
    if (!active || modelStatus !== "checking") return;
    let canceled = false;
    void hasCachedDeepLab().then((cached) => {
      if (!canceled) setModelStatus(cached ? "ready" : "missing");
    });
    return () => {
      canceled = true;
    };
  }, [active, modelStatus]);

  async function installModel() {
    if (!active || modelStatus !== "missing") return;
    setModelError(undefined);
    setModelStatus("installing");
    try {
      await model.install();
      if (mounted.current) setModelStatus("ready");
    } catch (error) {
      if (!mounted.current) return;
      setModelError(error instanceof Error ? error.message : "DeepLab 下载失败，请重试。");
      setModelStatus("missing");
    }
  }

  async function run(request: SelectionRequest, load: (valid: () => boolean) => Promise<void>) {
    const id = ++job.current;
    const valid = () =>
      job.current === id && latest.current.active && latest.current.photoId === photoId;
    setWorking(request.tool);
    setMessage(undefined);
    try {
      await load(valid);
    } catch (error) {
      if (valid()) setMessage(error instanceof Error ? error.message : "选区创建失败");
    } finally {
      if (valid()) setWorking(undefined);
    }
  }

  function apply(request: SelectionRequest, shape: RangeMaskShape | SmartMaskShape) {
    const previous = request.target.action === "replace" ? request.target.component : undefined;
    if (shape.kind === "range" && previous?.kind === "range") {
      shape = { ...shape, min: previous.min, max: previous.max, feather: previous.feather };
    }
    latest.current.onApply(request.target, shape);
    setWaiting(undefined);
    setMessage(undefined);
  }

  async function analyze() {
    if (!photoId) throw new Error("照片预览还未就绪");
    if (cache.current?.photoId === photoId) return cache.current.promise;
    const promise = captureMaskPixels(source).then(async (pixels) => ({
      scene: await model.analyze(pixels),
      pixels,
    }));
    cache.current = { photoId, promise };
    try {
      return await promise;
    } catch (error) {
      if (cache.current?.promise === promise) cache.current = undefined;
      throw error;
    }
  }

  function smart(request: SelectionRequest, kind: SmartMaskKind, point?: Point) {
    void run(request, async (valid) => {
      const result = await analyze().catch((error: unknown) => {
        if (!(error instanceof SmartMaskModelRequired)) throw error;
        if (valid()) {
          setModelStatus("missing");
          setWaiting(undefined);
        }
        return undefined;
      });
      if (!result || !valid()) return;
      const { scene, pixels } = result;
      const choices = smartMaskChoices(scene, kind, point, pixels);
      if (!choices.length) throw new Error(emptyResult[kind] ?? "未检测到符合条件的区域");
      if (kind === "people" || kind === "landscape")
        setWaiting({ type: "choices", request, scene, choices, picked: [0] });
      else apply(request, smartMaskShape(scene, kind, choices));
    });
  }

  function request(tool: FieldTool, target: FieldTarget = { action: "new" }) {
    if (!active || !photoId) return;
    if (modelStatus !== "ready" && smartMaskKinds.some((kind) => kind === tool)) return;
    cancel();
    const next = { tool, target };
    switch (tool) {
      case "color":
      case "object":
        setWaiting({ type: "point", request: next });
        break;
      case "luminance":
        void run(next, async (valid) => {
          const pixels = await captureMaskPixels(source);
          if (valid()) apply(next, luminanceRange(pixels));
        });
        break;
      case "depth":
        if (depthMap) void run(next, async () => apply(next, depthRange(depthMap)));
        else setWaiting({ type: "depth", request: next });
        break;
      default:
        smart(next, tool);
    }
  }

  function pick(point: Point) {
    if (working || waiting?.type !== "point") return;
    const next = waiting.request;
    if (next.tool === "object") smart(next, "object", point);
    else
      void run(next, async (valid) => {
        const pixels = await captureMaskPixels(source);
        if (valid()) apply(next, colorRange(pixels, point));
      });
  }

  function importDepth(file: File) {
    if (working || waiting?.type !== "depth") return;
    const next = waiting.request;
    void run(next, async (valid) => {
      const map = await loadDepthMap(file);
      if (valid()) apply(next, depthRange(map));
    });
  }

  function toggleChoice(index: number) {
    setWaiting((current) =>
      current?.type === "choices"
        ? {
            ...current,
            picked: current.picked.includes(index)
              ? current.picked.filter((i) => i !== index)
              : [...current.picked, index],
          }
        : current,
    );
  }

  function applyChoices() {
    if (waiting?.type !== "choices" || !waiting.picked.length) return;
    const { request, scene, choices, picked } = waiting;
    const kind = request.tool as SmartMaskKind;
    void run(request, async () =>
      apply(
        request,
        smartMaskShape(
          scene,
          kind,
          picked.map((i) => choices[i]),
        ),
      ),
    );
  }

  const preview = useMemo(() => {
    if (waiting?.type !== "choices" || !waiting.picked.length) return undefined;
    const { request, scene, choices, picked } = waiting;
    return smartMaskShape(
      scene,
      request.tool as SmartMaskKind,
      picked.map((i) => choices[i]),
    );
  }, [waiting]);

  return {
    waiting,
    working,
    message,
    request,
    cancel,
    pick,
    importDepth,
    modelStatus,
    modelError,
    installModel,
    toggleChoice,
    applyChoices,
    preview,
  };
}
