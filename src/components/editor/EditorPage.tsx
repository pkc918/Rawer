import { uiMessage, useUiText } from "@/i18n/uiText";
import { useMaskWorkspace } from "@/features/editor/use-mask-workspace";
import { useRetouch } from "@/features/editor/use-retouch";
import { useAgentRemovalMarks } from "@/features/editor/use-agent-removal-marks";
import { matchesPhotoValues, type AgentPhotoPreview } from "@/features/agent/photoSession";
import { updateEditorComponent } from "@/features/editor/editor-parameters";
import { defaultGeometry, type GeometryGuide } from "@/features/editor/geometry";
import { orientedUpright } from "@/features/editor/upright";
import type { CropSettings } from "@/features/editor/crop";
import { PreviewFrameQueue } from "@/features/editor/preview-frame-queue";
import { useSliderEdit } from "@/features/editor/use-slider-edit";
import type { CalibrationSettings } from "@/features/editor/calibration";
import {
  focusLensBlur,
  resolveLensBlur,
  type DepthPoint,
  type DepthStroke,
  type LensBlurSettings,
} from "@/features/editor/lens-blur";
import type { LensBlurWorkspace } from "./LensBlurPanel";
import { opticsLimits, resolveOptics, type OpticsSettings } from "@/features/editor/optics";
import { DetailInspector } from "@/components/editor/DetailInspector";
import {
  clampDetailPoint,
  defaultDetailViewport,
  readInspectorLayout,
  type DetailViewport,
  type DetailView,
} from "@/features/editor/detail-inspector";
import type { Point } from "@/features/editor/canvas-viewport";
import type { DetailSettings } from "@/features/editor/details";
import type { GradingSettings } from "@/features/editor/color-grading";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { FolderOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayout } from "@/components/layout/PageLayout";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import { useRawPreview } from "@/features/editor/use-raw-preview";
import { useBitmapPreview } from "@/features/editor/use-bitmap-preview";
import { AdjustmentsPanel } from "@/components/editor/AdjustmentsPanel";
import { AiColorWorkspace } from "@/components/editor/AiColorWorkspace";
import { EditorCanvas } from "@/components/editor/EditorCanvas";
import { EditorFilmstrip } from "@/components/editor/EditorFilmstrip";
import { MaskList } from "@/components/editor/MaskPanel";
import { cn } from "@/lib/utils";
import {
  createPhotoEditorState,
  updatePhotoEditorState,
  type AgentEditorChanges,
  type PhotoEditorState,
  type PhotoEditSnapshot,
} from "@/features/editor/editor-parameters";
import type { RawPreviewInfo } from "@/features/editor/raw-engine";
import type { EditorToolbarProps } from "@/components/editor/EditorToolbar";
import { defaultAdjustments, type EditorMode } from "@/features/editor/editor-state";
import { resolveAdjustments } from "@/features/editor/adjustments";
import { usePhotoAnalysis } from "@/features/editor/use-photo-analysis";
import { samplePixel, type ClippingWarnings, type PhotoSample } from "@/features/editor/histogram";
import {
  curveRegions,
  curveSampleInput,
  evaluateCurve,
  resolveCurves,
  type CurveSettings,
  type CurveTool,
} from "@/features/editor/curves";
import {
  changeCurveAdjustments,
  changeMixerAdjustments,
  changeGradingAdjustments,
  changeCalibrationAdjustments,
  changeDetailAdjustments,
  changeOpticsAdjustments,
  changeLensBlurAdjustments,
} from "@/features/editor/adjustment-commands";
import {
  mixerColors,
  mixerWeights,
  rgbToHsl,
  resolveMixer,
  targetMixer,
  type MixerAxis,
  type MixerColorSample,
  type MixerSettings,
} from "@/features/editor/color-mixer";

const floatingMaskListQuery = "(min-width: 75rem) and (min-height: 32rem)";

function subscribeToMaskLayout(onChange: () => void) {
  const viewport = window.matchMedia(floatingMaskListQuery);
  viewport.addEventListener("change", onChange);
  return () => viewport.removeEventListener("change", onChange);
}

export function EditorPage({
  mode = "manual",
  photos,
  activePhotoId,
  editorActions,
  onSelect,
  onBack,
  onAdjustmentsChange: commitAdjustmentsChange,
  onInitializePhoto,
  onParametersChange: commitParametersChange,
  onAgentChanges,
}: {
  mode?: EditorMode;
  photos: ProjectPhoto[];
  activePhotoId?: string;
  editorActions?: EditorToolbarProps;
  onSelect: (photoId: string) => void;
  onBack: () => void;
  onAdjustmentsChange: (photoId: string, adjustments: PhotoAdjustments) => void;
  onInitializePhoto?: (photoId: string, info: RawPreviewInfo) => void;
  onParametersChange?: (photoId: string, state: PhotoEditorState) => void;
  onAgentChanges: (
    photoId: string,
    changes: AgentEditorChanges,
    baseValues?: PhotoEditSnapshot,
  ) => void;
}) {
  const translateUi = useUiText();
  const [tool, setTool] = useState("adjust");
  const [agentPreviews, setAgentPreviews] = useState<Record<string, AgentPhotoPreview>>({});
  const latestPhotos = useRef(photos);
  latestPhotos.current = photos;
  function updateAgentPreview(event: AgentPhotoPreview) {
    setAgentPreviews((current) => {
      if (event.photo) return { ...current, [event.photoId]: event };
      if (current[event.photoId]?.requestId !== event.requestId) return current;
      const next = { ...current };
      delete next[event.photoId];
      return next;
    });
  }
  const [cropImageSize, setCropImageSize] = useState<{
    photoId: string;
    width: number;
    height: number;
  }>();
  const [straightening, setStraightening] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const [hiddenGeometry, setHiddenGeometry] = useState(false);
  const [cropGrid, setCropGrid] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  const [filmstrip, setFilmstrip] = useState({ mode, open: mode === "manual" });
  const [zoom, setZoom] = useState(1);
  const [original, setOriginal] = useState(false);
  const [comparePosition, setComparePosition] = useState(0.5);
  const [curveTool, setCurveTool] = useState<{ photoId: string; tool: CurveTool }>();
  const [curveTargetPoint, setCurveTargetPoint] = useState<{ index: number }>();
  const [mixerTool, setMixerTool] = useState<{ photoId: string; axis: MixerAxis }>();
  const [mixerSampledColor, setMixerSampledColor] = useState<MixerColorSample>();
  const [copiedMixer, setCopiedMixer] = useState<MixerSettings>();
  const [copiedCalibration, setCopiedCalibration] = useState<CalibrationSettings>();
  const [copiedGrading, setCopiedGrading] = useState<GradingSettings>();
  const [copiedLensBlur, setCopiedLensBlur] = useState<LensBlurSettings>();
  const [lensWorkspace, setLensWorkspace] = useState<LensBlurWorkspace>({
    depth: false,
    size: 12,
    feather: 70,
  });
  const [lensUpdates] = useState(() => new PreviewFrameQueue());
  useEffect(() => () => lensUpdates.cancel(), [lensUpdates]);
  const lensGesture = useRef<
    | {
        photoId: string;
        base: PhotoAdjustments | undefined;
        settings: LensBlurSettings;
        stroke?: DepthStroke;
        last: PhotoAdjustments;
      }
    | undefined
  >(undefined);
  const [copiedOptics, setCopiedOptics] = useState<OpticsSettings>();
  const [opticsGrid, setOpticsGrid] = useState(false);
  const [opticsSampleTarget, setOpticsSampleTarget] = useState<"purple" | "green">();
  const [copiedDetails, setCopiedDetails] = useState<DetailSettings>();
  const [detailInspection, setDetailInspection] = useState<{
    photoId: string;
    point: Point;
    open: boolean;
  }>();
  const [detailView, setDetailView] = useState<DetailView>("sharpen");
  const [detailZoom, setDetailZoom] = useState("1");
  const [detailMask, setDetailMask] = useState(false),
    [detailMaskPreview, setDetailMaskPreview] = useState(false);
  const [detailViewport, setDetailViewport] = useState(defaultDetailViewport);
  const [detailLayout, setDetailLayout] = useState(readInspectorLayout);
  const [detailAnchor, setDetailAnchor] = useState<Point>();
  const updateDetailPoint = useCallback(
    (point: Point) =>
      setDetailInspection((current) => {
        if (!current) return current;
        const next = clampDetailPoint(point, detailViewport);
        return next.x === current.point.x && next.y === current.point.y
          ? current
          : { ...current, point: next };
      }),
    [detailViewport],
  );
  const updateDetailViewport = useCallback((viewport: DetailViewport) => {
    setDetailViewport(viewport);
    setDetailInspection((current) => {
      if (!current) return current;
      const point = clampDetailPoint(current.point, viewport);
      return point.x === current.point.x && point.y === current.point.y
        ? current
        : { ...current, point };
    });
  }, []);
  const closeDetailInspection = () => {
    setDetailInspection((current) => (current ? { ...current, open: false } : current));
    setDetailMask(false);
    setDetailMaskPreview(false);
  };
  const mixerGesture = useRef<
    | {
        photoId: string;
        base: PhotoAdjustments;
        mixer: MixerSettings;
        axis: MixerAxis;
        weights: number[];
        last: PhotoAdjustments;
      }
    | undefined
  >(undefined);
  const curveGesture = useRef<
    | {
        photoId: string;
        base: PhotoAdjustments;
        curves: CurveSettings;
        tool: CurveTool;
        index: number;
        last: PhotoAdjustments;
      }
    | undefined
  >(undefined);
  const [previewEdit, setPreviewEdit] = useState<{
    photoId: string;
    adjustments: PhotoAdjustments;
    lensPainting?: boolean;
  }>();
  const [warningState, setWarningState] = useState<{
    photoId: string;
    warnings: ClippingWarnings;
  }>();
  const [warningPreview, setWarningPreview] = useState<{
    photoId: string;
    warning: keyof ClippingWarnings;
  }>();
  const [sample, setSample] = useState<{ photoId: string; point: PhotoSample }>();
  const showPanel = mode === "manual" && panelOpen;
  const showAiPanel = mode === "ai" && aiPanelOpen;
  const sidebarOpen = showPanel || showAiPanel;
  const panelId = useId();
  const aiPanelId = useId();
  // Reset each mode's default without remounting the animated filmstrip.
  if (filmstrip.mode !== mode) setFilmstrip({ mode, open: mode === "manual" });
  const selected = photos.find((photo) => photo.id === activePhotoId) ?? photos[0];
  const sliderEdit = useSliderEdit(selected, commitAdjustmentsChange, commitParametersChange);
  const onAdjustmentsChange = sliderEdit.adjustments;
  const onParametersChange = sliderEdit.parameters;
  const editedPhoto = sliderEdit.photo;
  const agentPreview = mode === "ai" && selected ? agentPreviews[selected.id] : undefined;
  const agentPhoto =
    agentPreview?.photo &&
    editedPhoto &&
    agentPreview.photo.assetId === editedPhoto.assetId &&
    matchesPhotoValues(editedPhoto, agentPreview.baseValues)
      ? agentPreview.photo
      : undefined;
  useEffect(() => {
    setStraightening(false);
    setGuiding(false);
    setHiddenGeometry(false);
    curveGesture.current = undefined;
    setCurveTool(undefined);
    setCurveTargetPoint(undefined);
    setPreviewEdit(undefined);
    mixerGesture.current = undefined;
    setMixerTool(undefined);
    setMixerSampledColor(undefined);
    setDetailInspection(undefined);
    setDetailMask(false);
    setDetailMaskPreview(false);
    setDetailView("sharpen");
    setDetailZoom("1");
    lensUpdates.cancel();
    lensGesture.current = undefined;
    setLensWorkspace((current) => ({ ...current, tool: undefined, depth: false }));
    setOpticsGrid(false);
    setOpticsSampleTarget(undefined);
    setDetailViewport(defaultDetailViewport);
  }, [selected?.id]);
  useEffect(() => {
    if (!showPanel || original) {
      setGuiding(false);
      setHiddenGeometry(false);
      lensUpdates.cancel();
      lensGesture.current = undefined;
      setLensWorkspace((current) => ({ ...current, tool: undefined, depth: false }));
      setOpticsGrid(false);
      setOpticsSampleTarget(undefined);
      setDetailInspection((current) => (current ? { ...current, open: false } : current));
      setDetailMask(false);
      setDetailMaskPreview(false);
      curveGesture.current = undefined;
      setCurveTool(undefined);
      setPreviewEdit(undefined);
      mixerGesture.current = undefined;
      setMixerTool(undefined);
    }
  }, [showPanel, original]);
  const active = useMemo(
    () =>
      editedPhoto && {
        ...(agentPhoto ?? editedPhoto),
        adjustments:
          previewEdit?.photoId === selected.id
            ? previewEdit.adjustments
            : resolveAdjustments((agentPhoto ?? editedPhoto).adjustments),
      },
    [editedPhoto, agentPhoto, previewEdit],
  );
  const cropping = mode === "manual" && tool === "crop" && !original;
  const masking = mode === "manual" && tool === "mask";
  const retouching = mode === "manual" && tool === "remove";
  const lensPainting = Boolean(previewEdit?.photoId === selected?.id && previewEdit?.lensPainting);
  const previewInteractive =
    lensPainting || sliderEdit.interactive || (masking && showPanel && !original);
  const rawPreview = useRawPreview(active, false, previewInteractive);
  const parameters = useMemo(() => {
    if (!selected) return undefined;
    const state = createPhotoEditorState(editedPhoto ?? selected, rawPreview.info);
    return previewEdit?.photoId === selected.id
      ? updatePhotoEditorState(state, previewEdit.adjustments)
      : state;
  }, [selected, editedPhoto, rawPreview.info, previewEdit]);
  useEffect(() => {
    if (selected && rawPreview.info) onInitializePhoto?.(selected.id, rawPreview.info);
  }, [selected?.id, rawPreview.info, onInitializePhoto]);
  const bitmapFrame = useBitmapPreview(active, false, Infinity, previewInteractive);
  const frame = rawPreview.frame ?? bitmapFrame;
  const displayed = rawPreview.photo ?? active;
  const wideMaskLayout = useSyncExternalStore(
    subscribeToMaskLayout,
    () => window.matchMedia(floatingMaskListQuery).matches,
    () => false,
  );
  const { analysis } = usePhotoAnalysis(
    displayed,
    frame,
    false,
    lensPainting || (masking && sliderEdit.interactive),
  );
  const warnings =
    warningState && warningState.photoId === active?.id
      ? warningState.warnings
      : { shadows: false, highlights: false };
  const hoveredWarning =
    warningPreview?.photoId === active?.id ? warningPreview?.warning : undefined;
  const rgb =
    analysis && sample?.photoId === active?.id
      ? samplePixel(analysis.pixels, sample?.point)
      : undefined;
  const editingEnabled = active?.isRaw ? rawPreview.ready : Boolean(active?.previewUrl);
  const removalMarks = useAgentRemovalMarks(
    selected,
    showAiPanel && editingEnabled && !original && !agentPhoto,
  );
  const masks = useMaskWorkspace({
    photoId: active?.id,
    active: masking && showPanel && !original && editingEnabled,
    settings: parameters?.values.masks,
    source: frame?.maskSource ?? frame?.canvas ?? displayed?.previewUrl,
    depthMap: parameters?.values.lensBlur.depthMap,
    onChange: (settings) => {
      if (active && parameters)
        onParametersChange(active.id, updateEditorComponent(parameters, "masks", settings));
    },
  });
  const showFloatingMaskList =
    masking && showPanel && wideMaskLayout && Boolean(masks.panel.selected);
  const retouch = useRetouch({
    photoId: active?.id,
    active: retouching && showPanel && !original && editingEnabled,
    settings: parameters?.values.retouch,
    blemishes: parameters?.values.blemishes,
    pixels: analysis?.pixels,
    onChange: (component, settings) => {
      if (active && parameters)
        onParametersChange(active.id, updateEditorComponent(parameters, component, settings));
    },
  });
  const detailInspecting = Boolean(
    detailInspection?.open &&
    detailInspection.photoId === active?.id &&
    showPanel &&
    editingEnabled &&
    !original,
  );
  function updateLensWorkspace(patch: Partial<LensBlurWorkspace>) {
    if (Object.prototype.hasOwnProperty.call(patch, "tool")) {
      lensUpdates.cancel();
      lensGesture.current = undefined;
      setPreviewEdit(undefined);
    }
    setLensWorkspace((current) => ({ ...current, ...patch }));
    if (patch.tool) {
      setOriginal(false);
      setCurveTool(undefined);
      setMixerTool(undefined);
      setOpticsSampleTarget(undefined);
      closeDetailInspection();
    }
  }
  const lensTool =
    showPanel && !original && editingEnabled && active?.adjustments.lensBlur?.enabled
      ? lensWorkspace.tool
      : undefined;
  const lensCanvasTool =
    lensTool && active
      ? {
          size: lensTool === "point" ? undefined : lensWorkspace.size,
          onStart: (point: DepthPoint, aspect: number) => {
            const settings = resolveLensBlur(selected?.adjustments?.lensBlur);
            if (lensTool !== "point" && settings.strokes.length >= 64) return false;
            if (lensTool === "blur" && settings.focusNear === 0 && settings.focusFar === 100)
              return false;
            const stroke: DepthStroke | undefined =
              lensTool === "point"
                ? undefined
                : {
                    mode: lensTool,
                    size: lensWorkspace.size,
                    feather: lensWorkspace.feather,
                    points: [point],
                  };
            const changes = stroke
              ? { strokes: [...settings.strokes, stroke] }
              : focusLensBlur(settings, point, aspect);
            const last = stroke
              ? {
                  ...resolveAdjustments(selected?.adjustments),
                  lensBlur: {
                    ...settings,
                    strokes: [...settings.strokes, { ...stroke, points: stroke.points.slice() }],
                  },
                }
              : changeLensBlurAdjustments(selected?.adjustments, changes);
            lensGesture.current = {
              photoId: active.id,
              base: selected?.adjustments,
              settings,
              stroke,
              last,
            };
            setPreviewEdit({
              photoId: active.id,
              adjustments: last,
              lensPainting: Boolean(stroke),
            });
            return true;
          },
          onMove: (point: DepthPoint, aspect: number, final = false) => {
            const drag = lensGesture.current;
            if (!drag?.stroke || drag.photoId !== active.id) return;
            const stroke = drag.stroke,
              last = stroke.points[stroke.points.length - 1];
            const distance = Math.hypot(
              (point.x - last.x) * Math.max(1, aspect),
              (point.y - last.y) * Math.max(1, 1 / aspect),
            );
            const step = (stroke.size / 100) * 0.15;
            if (distance === 0 || (!final && distance < step)) return;
            // Keep a bounded path; the rasterizer connects adjacent control points.
            if (stroke.points.length >= 256)
              stroke.points = stroke.points.filter((_, i) => i % 2 === 0 || i === 255);
            stroke.points.push(point);
            lensUpdates.schedule(() => {
              if (lensGesture.current !== drag) return;
              // This draft is trusted UI state. Copy only the current path, not
              // the imported depth map or all completed strokes on every event.
              const lensBlur = {
                ...drag.settings,
                strokes: [...drag.settings.strokes, { ...stroke, points: stroke.points.slice() }],
              };
              setPreviewEdit({
                photoId: drag.photoId,
                adjustments: { ...resolveAdjustments(drag.base), lensBlur },
                lensPainting: true,
              });
            });
          },
          onEnd: (cancel: boolean) => {
            const drag = lensGesture.current;
            lensUpdates.cancel();
            lensGesture.current = undefined;
            if (drag && !cancel && drag.photoId === active.id) {
              const committed = drag.stroke
                ? changeLensBlurAdjustments(drag.base, {
                    strokes: [...drag.settings.strokes, drag.stroke],
                  })
                : drag.last;
              onAdjustmentsChange(drag.photoId, committed);
            }
            setPreviewEdit(undefined);
          },
        }
      : undefined;
  function toggleDetailInspection(open: boolean) {
    if (!active) return;
    if (!open) {
      closeDetailInspection();
      return;
    }
    setLensWorkspace((current) => ({ ...current, tool: undefined }));
    setDetailInspection((current) => ({
      photoId: active.id,
      open: true,
      point:
        current?.photoId === active.id
          ? current.point
          : sample?.photoId === active.id
            ? sample.point
            : { x: 0.5, y: 0.5 },
    }));
    setOriginal(false);
    setCurveTool(undefined);
    setMixerTool(undefined);
    setPreviewEdit(undefined);
  }
  const curveTarget =
    active && curveTool?.photoId === active.id && showPanel && editingEnabled && !original
      ? curveTool.tool
      : undefined;
  const mixerTarget =
    active &&
    mixerTool?.photoId === active.id &&
    showPanel &&
    editingEnabled &&
    !original &&
    active.adjustments.mixer?.enabled !== false
      ? mixerTool.axis
      : undefined;
  // Sample before mixer/curves/effects: edited hues must not jump into another band.
  // A separate bounded preview exists only while the target tool is active.
  const mixerSource = useMemo(
    () =>
      selected && mixerTarget
        ? {
            ...selected,
            adjustments: {
              ...resolveAdjustments(selected.adjustments),
              lensBlur: undefined,
              mixer: undefined,
              grading: undefined,
              details: undefined,
              curves: undefined,
              texture: 0,
              clarity: 0,
              dehaze: 0,
              vignette: 0,
              grain: 0,
            },
          }
        : undefined,
    [selected, mixerTarget],
  );
  const mixerRaw = useRawPreview(mixerSource, false);
  const mixerBitmap = useBitmapPreview(mixerSource, false, 512);
  const mixerFrame = mixerRaw.frame ?? mixerBitmap;
  const { analysis: mixerAnalysis } = usePhotoAnalysis(
    mixerFrame || mixerRaw.ready ? mixerRaw.photo : undefined,
    mixerFrame,
  );
  const targetInput = useMemo(
    () =>
      curveTarget && rgb
        ? curveSampleInput(resolveCurves(active?.adjustments.curves), curveTarget.channel, rgb)
        : undefined,
    [curveTarget, rgb, active?.adjustments.curves],
  );
  function previewCurves(curves?: CurveSettings) {
    if (!active || !curves) {
      setPreviewEdit(undefined);
      return;
    }
    setOriginal(false);
    setPreviewEdit({
      photoId: active.id,
      adjustments: changeCurveAdjustments(selected?.adjustments, curves),
    });
  }
  const opticsTarget =
    opticsSampleTarget && showPanel && !original && active?.adjustments?.optics?.enabled !== false
      ? opticsSampleTarget
      : undefined;
  const targetAdjustment =
    opticsTarget && active && analysis
      ? {
          onStart: (point: PhotoSample) => {
            const rgb = samplePixel(analysis.pixels, point);
            if (!rgb) return false;
            const [hue, saturation] = rgbToHsl(rgb.map((v) => v / 255));
            const key = `${opticsTarget}Hue` as const;
            const [min, max] = opticsLimits[key];
            if (saturation < 0.05 || hue < min || hue > max) return false;
            onAdjustmentsChange(
              active.id,
              changeOpticsAdjustments(selected?.adjustments, {
                [key]: Math.round(hue),
                [`${opticsTarget}Amount`]: Math.max(
                  50,
                  resolveOptics(selected?.adjustments?.optics)[`${opticsTarget}Amount`],
                ),
              }),
            );
            setOpticsSampleTarget(undefined);
            return false;
          },
          onDrag: () => {},
          onEnd: () => {},
        }
      : mixerTarget && active
        ? {
            onStart: (point: PhotoSample) => {
              const rgb = mixerAnalysis && samplePixel(mixerAnalysis.pixels, point);
              if (!rgb) return false;
              const [h, s] = rgbToHsl(rgb.map((v) => v / 255));
              if (s < 0.01) return false;
              const weights = mixerWeights(h);
              const base = resolveAdjustments(selected?.adjustments);
              setMixerSampledColor({
                color: mixerColors[weights.indexOf(Math.max(...weights))].key,
              });
              mixerGesture.current = {
                photoId: active.id,
                base,
                mixer: resolveMixer(base.mixer),
                axis: mixerTarget,
                weights,
                last: base,
              };
              return true;
            },
            onDrag: (deltaY: number) => {
              const drag = mixerGesture.current;
              if (!drag || drag.photoId !== active.id) return;
              drag.last = changeMixerAdjustments(
                drag.base,
                targetMixer(drag.mixer, drag.axis, drag.weights, -deltaY * 0.5),
              );
              setPreviewEdit({ photoId: drag.photoId, adjustments: drag.last });
            },
            onEnd: (cancel: boolean) => {
              const drag = mixerGesture.current;
              mixerGesture.current = undefined;
              if (drag && !cancel && drag.photoId === active.id)
                onAdjustmentsChange(drag.photoId, drag.last);
              setPreviewEdit(undefined);
            },
          }
        : curveTarget && analysis && active
          ? {
              onStart: (point: PhotoSample) => {
                const rgb = samplePixel(analysis.pixels, point);
                if (!rgb) return false;
                const curves = resolveCurves(selected?.adjustments?.curves),
                  base = resolveAdjustments(selected?.adjustments);
                const input = curveSampleInput(curves, curveTarget.channel, rgb);
                let index: number;
                if (curveTarget.mode === "point") {
                  const list = curves[curveTarget.channel];
                  index = list.findIndex((p) => Math.abs(p.x - input) <= 8);
                  if (index < 0) {
                    if (list.length >= 32) return false;
                    const x = Math.max(list[0].x, Math.min(list[list.length - 1].x, input));
                    index = list.findIndex((p) => p.x >= x);
                    if (list[index]?.x !== x)
                      list.splice(index, 0, { x, y: Math.round(evaluateCurve(list, x)) });
                  }
                  setCurveTargetPoint({ index });
                } else index = [...curves.parametric.splits, 255].findIndex((x) => input <= x);
                const last = changeCurveAdjustments(base, curves);
                curveGesture.current = {
                  photoId: active.id,
                  base,
                  curves: resolveCurves(curves),
                  tool: curveTarget,
                  index,
                  last,
                };
                setOriginal(false);
                setPreviewEdit({ photoId: active.id, adjustments: last });
                return true;
              },
              onDrag: (deltaY: number) => {
                const drag = curveGesture.current;
                if (!drag || drag.photoId !== active.id) return;
                const curves = resolveCurves(drag.curves),
                  delta = Math.round(-deltaY * 0.5);
                if (drag.tool.mode === "point") {
                  const p = curves[drag.tool.channel][drag.index];
                  p.y = Math.max(0, Math.min(255, p.y + delta));
                } else {
                  const key = curveRegions[drag.index];
                  curves.parametric[key] = Math.max(
                    -100,
                    Math.min(100, curves.parametric[key] + delta),
                  );
                }
                drag.last = changeCurveAdjustments(drag.base, curves);
                setPreviewEdit({ photoId: drag.photoId, adjustments: drag.last });
              },
              onEnd: (cancel: boolean) => {
                const drag = curveGesture.current;
                curveGesture.current = undefined;
                if (drag && !cancel && drag.photoId === active.id)
                  onAdjustmentsChange(drag.photoId, drag.last);
                setPreviewEdit(undefined);
              },
            }
          : undefined;
  const actions = editorActions && {
    ...editorActions,
    canExport: active?.isRaw ? rawPreview.ready && !rawPreview.busy : editorActions.canExport,
    onExport: () =>
      editorActions.onExport({
        canvas: frame?.canvas,
        previewUrl: displayed?.previewUrl,
      }),
  };
  const index = photos.findIndex((photo) => photo.id === active?.id);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (cropping && guiding && event.key === "Escape") {
        event.preventDefault();
        setGuiding(false);
        return;
      }
      if (
        cropping &&
        (event.key === "Escape" ||
          (event.key === "Enter" &&
            !(event.target instanceof HTMLElement && event.target.closest("input, button"))))
      ) {
        event.preventDefault();
        setTool("adjust");
        return;
      }
      if (event.key === "Escape" && lensWorkspace.tool) {
        event.preventDefault();
        lensUpdates.cancel();
        lensGesture.current = undefined;
        setLensWorkspace((current) => ({ ...current, tool: undefined }));
        setPreviewEdit(undefined);
        return;
      }
      if (event.key === "Escape" && opticsSampleTarget) {
        event.preventDefault();
        setOpticsSampleTarget(undefined);
        setPreviewEdit(undefined);
        return;
      }
      if (event.key === "Escape" && detailInspecting) {
        event.preventDefault();
        setDetailInspection((current) => (current ? { ...current, open: false } : current));
        setDetailMask(false);
        setDetailMaskPreview(false);
        return;
      }
      if (event.key === "Escape" && (curveTool || mixerTool)) {
        curveGesture.current = undefined;
        setCurveTool(undefined);
        setPreviewEdit(undefined);
        mixerGesture.current = undefined;
        setMixerTool(undefined);
        return;
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, [contenteditable="true"]')
      )
        return;
      if (
        editorActions &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "z"
      ) {
        event.preventDefault();
        if (curveGesture.current || mixerGesture.current || lensGesture.current) {
          lensUpdates.cancel();
          lensGesture.current = undefined;
          curveGesture.current = undefined;
          mixerGesture.current = undefined;
          setPreviewEdit(undefined);
          return;
        }
        setPreviewEdit(undefined);
        if (event.shiftKey) {
          if (editorActions.canRedo) editorActions.onRedo();
        } else if (editorActions.canUndo) editorActions.onUndo();
        return;
      }
      if (
        event.key.toLowerCase() === "j" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        active &&
        analysis
      ) {
        event.preventDefault();
        setWarningState((current) => {
          const enabled =
            current?.photoId === active.id &&
            (current.warnings.shadows || current.warnings.highlights);
          return { photoId: active.id, warnings: { shadows: !enabled, highlights: !enabled } };
        });
        return;
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          '[role="slider"], [role="tablist"], [role="menu"], [role="listbox"], [role="combobox"]',
        )
      )
        return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const next = photos[index + (event.key === "ArrowLeft" ? -1 : 1)];
      if (next) {
        event.preventDefault();
        onSelect(next.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    cropping,
    guiding,
    photos,
    index,
    onSelect,
    active,
    analysis,
    curveTool,
    mixerTool,
    opticsSampleTarget,
    lensWorkspace.tool,
    editorActions,
    detailInspecting,
  ]);

  if (!active || !displayed)
    return (
      <PageLayout>
        <div className="flex min-h-80 flex-col items-center justify-center gap-4 text-muted-foreground">
          <FolderOpen aria-hidden="true" className="size-9" strokeWidth={1.2} />
          <p className="text-sm">{translateUi("没有可编辑的照片，请重新选择照片来源")}</p>
          <Button variant="outline" className="rounded-[10px] text-xs" onClick={onBack}>
            {translateUi("返回编辑首页")}
          </Button>
        </div>
      </PageLayout>
    );

  const sourceAspect =
    cropImageSize?.photoId === active.id ? cropImageSize.width / cropImageSize.height : 1;
  function addGeometryGuide(guide: GeometryGuide) {
    const geometry = parameters?.geometry;
    if (!parameters || !active || geometry?.upright !== "guided") return;
    const previous = geometry.guides ?? [];
    if (
      previous.length >= 4 ||
      Math.hypot((guide.start.x - guide.end.x) * sourceAspect, guide.start.y - guide.end.y) < 0.02
    )
      return;
    const guides = [...previous, guide];
    const correction = orientedUpright("guided", geometry, sourceAspect, undefined, guides);
    onParametersChange(active.id, { ...parameters, geometry: { ...geometry, guides, correction } });
  }

  return (
    <div
      aria-label={translateUi("照片编辑器")}
      onPointerDownCapture={sliderEdit.begin}
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden [--editor-filmstrip-size:9.5rem] [--editor-panel-size:20rem] lg:[--editor-filmstrip-size:10.5rem] lg:[--editor-panel-size:22rem]"
    >
      <div className="relative isolate flex min-h-0 min-w-0 flex-1 overflow-hidden bg-editor-canvas">
        <EditorCanvas
          key={active.id}
          photo={rawPreview.busy && active.previewKind === "embedded" ? active : displayed}
          onImageSize={(size) =>
            setCropImageSize((current) =>
              current?.photoId === active.id &&
              current.width === size.width &&
              current.height === size.height
                ? current
                : { photoId: active.id, ...size },
            )
          }
          cropTool={
            cropping && editingEnabled && parameters
              ? {
                  value: parameters.values.crop,
                  grid: cropGrid,
                  straighten: straightening,
                  onStraightenDone: () => setStraightening(false),
                  onChange: (crop) =>
                    onParametersChange(active.id, updateEditorComponent(parameters, "crop", crop)),
                }
              : undefined
          }
          geometryGuides={
            cropping &&
            showPanel &&
            guiding &&
            editingEnabled &&
            parameters?.geometry?.upright === "guided"
              ? { values: parameters.geometry.guides ?? [], onAdd: addGeometryGuide }
              : undefined
          }
          fitAreaClassName={
            cropping || retouching || mode === "ai"
              ? `${sidebarOpen ? "mr-[calc(var(--editor-panel-size)+0.5rem)]" : ""} ${filmstrip.open ? "mb-(--editor-filmstrip-size)" : "mb-14"}`
              : undefined
          }
          frame={frame}
          adjustments={
            cropping && hiddenGeometry && active.adjustments.geometry
              ? {
                  ...active.adjustments,
                  geometry: {
                    ...defaultGeometry,
                    orientation: active.adjustments.geometry.orientation,
                  },
                }
              : active.adjustments
          }
          comparison={
            original ? { position: comparePosition, onChange: setComparePosition } : undefined
          }
          onZoomChange={setZoom}
          loadingMessage={rawPreview.loadingMessage}
          errorMessage={rawPreview.error}
          analysis={analysis}
          targetAdjustment={targetAdjustment}
          lensBlurTool={lensCanvasTool}
          maskBrush={masks.brush}
          maskOverlay={masks.overlay}
          maskOverlayRef={masks.overlayRef}
          retouchBrush={retouch.brush ?? removalMarks.brush}
          retouchOverlay={retouch.overlay ?? removalMarks.overlay}
          retouchMarks={removalMarks.controls.available ? removalMarks.controls.strokes : undefined}
          spotView={retouch.spotView}
          lensBlurDepth={
            showPanel &&
            !original &&
            Boolean(active.adjustments.lensBlur?.enabled) &&
            lensWorkspace.depth
          }
          opticsGrid={showPanel && !original && opticsGrid}
          detailSelection={
            detailInspecting && detailInspection
              ? {
                  point: detailInspection.point,
                  viewport: detailViewport,
                  onChange: updateDetailPoint,
                  onAnchorChange: setDetailAnchor,
                }
              : undefined
          }
          warnings={{
            shadows: warnings.shadows || hoveredWarning === "shadows",
            highlights: warnings.highlights || hoveredWarning === "highlights",
          }}
          onSample={(point) => setSample(point ? { photoId: active.id, point } : undefined)}
        />
        {detailInspection && detailInspection.photoId === active.id && (
          <DetailInspector
            key={`inspector:${active.id}`}
            open={detailInspecting}
            photo={active}
            previewFrame={frame}
            info={rawPreview.info}
            point={detailInspection.point}
            view={detailView}
            zoom={detailZoom}
            onZoomChange={setDetailZoom}
            mask={detailMask || detailMaskPreview}
            layout={detailLayout}
            anchor={detailAnchor}
            panelOpen={sidebarOpen}
            filmstripOpen={filmstrip.open}
            onPointChange={updateDetailPoint}
            onViewportChange={updateDetailViewport}
            onMaskChange={setDetailMask}
            onLayoutChange={setDetailLayout}
            onChange={(changes) => {
              onAdjustmentsChange(
                active.id,
                changeDetailAdjustments(selected?.adjustments, changes),
              );
              setPreviewEdit(undefined);
            }}
            onClose={closeDetailInspection}
          />
        )}
        <EditorFilmstrip
          open={filmstrip.open}
          onOpenChange={(open) => setFilmstrip({ mode, open })}
          photos={photos.map((photo) =>
            photo.id === active.id ? { ...photo, adjustments: active.adjustments } : photo,
          )}
          activeFrame={frame}
          activePhotoId={active.id}
          onSelect={onSelect}
          panelOpen={sidebarOpen}
          zoom={zoom}
          editorActions={actions}
        />
        {showFloatingMaskList && (
          <div
            className={cn(
              "island absolute top-1 right-[calc(var(--editor-panel-size)+0.5rem)] z-20 w-54 overflow-y-auto overscroll-contain p-1",
              filmstrip.open
                ? "max-h-[calc(100%-var(--editor-filmstrip-size)-0.5rem)]"
                : "max-h-[calc(100%-4rem)]",
            )}
          >
            <MaskList panel={masks.panel} disabled={!editingEnabled || original} />
          </div>
        )}
        <AdjustmentsPanel
          tool={tool}
          maskPanel={masks.panel}
          maskListFloating={wideMaskLayout}
          retouchPanel={retouch.panel}
          onToolChange={(next) => {
            setTool(next);
            setStraightening(false);
            setGuiding(false);
            setHiddenGeometry(false);
            setOriginal(false);
            setCurveTool(undefined);
            setMixerTool(undefined);
            setOpticsSampleTarget(undefined);
            setOpticsGrid(false);
            closeDetailInspection();
            lensUpdates.cancel();
            lensGesture.current = undefined;
            setLensWorkspace((current) => ({ ...current, tool: undefined, depth: false }));
            setPreviewEdit(undefined);
          }}
          cropAspect={sourceAspect}
          geometryPreview={!hiddenGeometry}
          onToggleGeometryPreview={() => setHiddenGeometry((hidden) => !hidden)}
          guiding={guiding}
          onGuidingChange={(value) => {
            if (value) setHiddenGeometry(false);
            setGuiding(value);
          }}
          straightening={straightening}
          onStraighteningChange={setStraightening}
          cropGrid={cropGrid}
          onCropGridChange={setCropGrid}
          onCropChange={(crop: CropSettings) => {
            if (parameters)
              onParametersChange(active.id, updateEditorComponent(parameters, "crop", crop));
          }}
          id={panelId}
          open={showPanel}
          photo={displayed}
          parameters={parameters}
          onParametersChange={(state) => {
            if (state.geometry !== parameters?.geometry) setHiddenGeometry(false);
            onParametersChange(active.id, state);
          }}
          original={original}
          onToggleOriginal={() => {
            if (!original) setComparePosition(0.5);
            setOriginal((show) => !show);
          }}
          editorActions={actions}
          editingEnabled={editingEnabled}
          previewNotice={
            rawPreview.error || (active.isRaw && !rawPreview.enabled)
              ? {
                  text: rawPreview.error
                    ? uiMessage(rawPreview.error)
                    : translateUi("请在桌面版中打开 RAW 照片进行调色"),
                  error: Boolean(rawPreview.error),
                }
              : undefined
          }
          whiteBalance={rawPreview.whiteBalance}
          cameraLook={rawPreview.info?.cameraLook}
          onCurvePreview={previewCurves}
          curveTarget={curveTarget}
          curveSampleInput={targetInput}
          curveTargetPoint={curveTargetPoint}
          onCurveTargetChange={(tool) => {
            setLensWorkspace((current) => ({ ...current, tool: undefined }));
            setOpticsSampleTarget(undefined);
            closeDetailInspection();
            mixerGesture.current = undefined;
            setMixerTool(undefined);
            curveGesture.current = undefined;
            setPreviewEdit(undefined);
            setCurveTargetPoint(undefined);
            setCurveTool(tool ? { photoId: active.id, tool } : undefined);
            setOriginal(false);
          }}
          mixerTarget={mixerTarget}
          mixerSampledColor={mixerTarget ? mixerSampledColor : undefined}
          onMixerTargetChange={(axis) => {
            setLensWorkspace((current) => ({ ...current, tool: undefined }));
            setOpticsSampleTarget(undefined);
            closeDetailInspection();
            curveGesture.current = undefined;
            setCurveTool(undefined);
            mixerGesture.current = undefined;
            setPreviewEdit(undefined);
            setMixerTool(axis ? { photoId: active.id, axis } : undefined);
            setOriginal(false);
          }}
          onMixerPreview={(mixer) => {
            setOriginal(false);
            setPreviewEdit(
              mixer
                ? {
                    photoId: active.id,
                    adjustments: changeMixerAdjustments(selected?.adjustments, mixer),
                  }
                : undefined,
            );
          }}
          detailInspecting={detailInspecting}
          detailView={detailView}
          onDetailInspectChange={toggleDetailInspection}
          onDetailViewChange={(view) => {
            setDetailView(view);
            setDetailMask(false);
            setDetailMaskPreview(false);
          }}
          onDetailMaskPreviewChange={(mask) => {
            setDetailMaskPreview(mask);
            if (mask && !detailInspecting) {
              toggleDetailInspection(true);
              setDetailView("sharpen");
            }
          }}
          opticsGrid={opticsGrid}
          onOpticsGridChange={setOpticsGrid}
          opticsSampleTarget={opticsTarget}
          onOpticsSampleTargetChange={(target) => {
            setLensWorkspace((current) => ({ ...current, tool: undefined }));
            setOpticsSampleTarget(target);
            setCurveTool(undefined);
            setMixerTool(undefined);
            setPreviewEdit(undefined);
            if (target) setOriginal(false);
          }}
          lensBlurAspect={analysis ? analysis.pixels.width / analysis.pixels.height : 1}
          lensBlurPainting={lensPainting}
          lensBlurWorkspace={lensWorkspace}
          onLensBlurWorkspaceChange={updateLensWorkspace}
          onLensBlurPreview={(lensBlur) => {
            if (lensBlur) setOriginal(false);
            setPreviewEdit(
              lensBlur
                ? {
                    photoId: active.id,
                    adjustments: changeLensBlurAdjustments(selected?.adjustments, lensBlur),
                  }
                : undefined,
            );
          }}
          onLensBlurCopy={setCopiedLensBlur}
          canPasteLensBlur={Boolean(copiedLensBlur)}
          onLensBlurPaste={() => {
            if (!copiedLensBlur) return;
            setOriginal(false);
            onAdjustmentsChange(
              active.id,
              changeLensBlurAdjustments(selected?.adjustments, copiedLensBlur),
            );
            setPreviewEdit(undefined);
          }}
          onOpticsPreview={(optics) => {
            if (optics) {
              setOriginal(false);
              setCurveTool(undefined);
              setMixerTool(undefined);
            }
            setPreviewEdit(
              optics
                ? {
                    photoId: active.id,
                    adjustments: changeOpticsAdjustments(selected?.adjustments, optics),
                  }
                : undefined,
            );
          }}
          onOpticsCopy={setCopiedOptics}
          canPasteOptics={Boolean(copiedOptics)}
          onOpticsPaste={() => {
            if (!copiedOptics) return;
            setOriginal(false);
            onAdjustmentsChange(
              active.id,
              changeOpticsAdjustments(selected?.adjustments, structuredClone(copiedOptics)),
            );
            setPreviewEdit(undefined);
          }}
          onDetailPreview={(details) => {
            if (details) {
              setOriginal(false);
              setCurveTool(undefined);
              setMixerTool(undefined);
            }
            setPreviewEdit(
              details
                ? {
                    photoId: active.id,
                    adjustments: changeDetailAdjustments(selected?.adjustments, details),
                  }
                : undefined,
            );
          }}
          onDetailCopy={setCopiedDetails}
          canPasteDetails={Boolean(copiedDetails)}
          onDetailPaste={() => {
            if (!copiedDetails) return;
            setOriginal(false);
            onAdjustmentsChange(
              active.id,
              changeDetailAdjustments(selected?.adjustments, copiedDetails),
            );
            setPreviewEdit(undefined);
          }}
          onCalibrationPreview={(calibration) => {
            if (calibration) {
              setOriginal(false);
              setCurveTool(undefined);
              setMixerTool(undefined);
            }
            setPreviewEdit(
              calibration
                ? {
                    photoId: active.id,
                    adjustments: changeCalibrationAdjustments(selected?.adjustments, calibration),
                  }
                : undefined,
            );
          }}
          onCalibrationCopy={(settings) => setCopiedCalibration({ ...settings })}
          canPasteCalibration={Boolean(copiedCalibration)}
          onCalibrationPaste={() => {
            if (!copiedCalibration) return;
            setOriginal(false);
            onAdjustmentsChange(
              active.id,
              changeCalibrationAdjustments(selected?.adjustments, copiedCalibration),
            );
            setPreviewEdit(undefined);
          }}
          onGradingPreview={(grading) => {
            if (grading) {
              setOriginal(false);
              setCurveTool(undefined);
              setMixerTool(undefined);
            }
            setPreviewEdit(
              grading
                ? {
                    photoId: active.id,
                    adjustments: changeGradingAdjustments(selected?.adjustments, grading),
                  }
                : undefined,
            );
          }}
          onGradingCopy={setCopiedGrading}
          canPasteGrading={Boolean(copiedGrading)}
          onGradingPaste={() => {
            if (!copiedGrading) return;
            setOriginal(false);
            onAdjustmentsChange(
              active.id,
              changeGradingAdjustments(selected?.adjustments, copiedGrading),
            );
            setPreviewEdit(undefined);
          }}
          onMixerCopy={setCopiedMixer}
          canPasteMixer={Boolean(copiedMixer)}
          onMixerPaste={() => {
            if (!copiedMixer) return;
            setOriginal(false);
            onAdjustmentsChange(
              active.id,
              changeMixerAdjustments(selected?.adjustments, copiedMixer),
            );
            setPreviewEdit(undefined);
          }}
          onAdjustmentsChange={(patch) => {
            setOriginal(false);
            onAdjustmentsChange(active.id, {
              ...(active.adjustments ?? defaultAdjustments),
              ...patch,
              ...(active.isRaw ? { engineVersion: 1 } : {}),
            });
            setPreviewEdit(undefined);
          }}
          histogram={{
            analysis,
            warnings,
            loading: rawPreview.busy && !rawPreview.ready,
            loadingText: rawPreview.loadingMessage,
            rgb,
            onWarningsChange: (next) => setWarningState({ photoId: active.id, warnings: next }),
            onWarningPreview: (warning) =>
              setWarningPreview(warning ? { photoId: active.id, warning } : undefined),
            onPreview: (patch) => {
              if (!patch) {
                setPreviewEdit(undefined);
                return;
              }
              setOriginal(false);
              setPreviewEdit({
                photoId: active.id,
                adjustments: {
                  ...active.adjustments!,
                  ...patch,
                  ...(active.isRaw ? { engineVersion: 1 } : {}),
                },
              });
            },
          }}
        />
        <AiColorWorkspace
          id={aiPanelId}
          open={showAiPanel}
          photo={selected}
          onAgentChanges={onAgentChanges}
          getPhoto={(photoId) => latestPhotos.current.find((item) => item.id === photoId)}
          onPhotoPreview={updateAgentPreview}
          removalMarks={removalMarks.controls}
          disabled={!editingEnabled}
        />
        <div className="absolute top-4 right-4 z-30">
          <Button
            variant="toolbar"
            size="icon"
            aria-label={sidebarOpen ? translateUi("收起侧栏") : translateUi("展开侧栏")}
            aria-expanded={sidebarOpen}
            aria-controls={mode === "manual" ? panelId : aiPanelId}
            onClick={() => {
              if (mode === "manual") setPanelOpen((open) => !open);
              else setAiPanelOpen((open) => !open);
            }}
            className="size-9 bg-background/60 shadow-xs backdrop-blur-xl"
          >
            {sidebarOpen ? (
              <PanelRightClose aria-hidden="true" className="size-4.5" strokeWidth={2} />
            ) : (
              <PanelRightOpen aria-hidden="true" className="size-4.5" strokeWidth={2} />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
