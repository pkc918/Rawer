import { useUiText } from "@/i18n/uiText";
import { MaskPanel } from "./MaskPanel";
import type { useMaskWorkspace } from "@/features/editor/use-mask-workspace";
import { RemovePanel } from "./RemovePanel";
import { BlemishRemovalPanel } from "./BlemishRemovalPanel";
import type { useRetouch } from "@/features/editor/use-retouch";
import { GeometryPanel } from "./GeometryPanel";
import { CropPanel } from "./CropPanel";
import { EditorSidebar } from "./EditorSidebar";
import { orientCrop, type CropSettings } from "@/features/editor/crop";
import {
  changeOrientation,
  defaultGeometry,
  orientedAspect,
  type OrientationAction,
} from "@/features/editor/geometry";
import type { CalibrationSettings } from "@/features/editor/calibration";
import type { LensBlurSettings } from "@/features/editor/lens-blur";
import type { LensBlurWorkspace } from "./LensBlurPanel";
import type { OpticsSettings } from "@/features/editor/optics";
import type { DetailView } from "@/features/editor/detail-inspector";
import type { DetailSettings } from "@/features/editor/details";
import type { GradingSettings } from "@/features/editor/color-grading";
import {
  Check,
  CircleDashed,
  Crop,
  Download,
  Eraser,
  LoaderCircle,
  SlidersHorizontal,
} from "lucide-react";
import { BeforeAfterIcon } from "@/components/icons/BeforeAfterIcon";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PhotoHistogram, PhotoInfo, usePhotoMetadata } from "@/components/editor/PhotoHistogram";
import { LightPanel } from "@/components/editor/LightPanel";
import { ColorPanel } from "@/components/editor/ColorPanel";
import { EffectsPanel } from "@/components/editor/EffectsPanel";
import { CurvesPanel } from "@/components/editor/CurvesPanel";
import { ColorMixerPanel } from "@/components/editor/ColorMixerPanel";
import { ColorGradingPanel } from "@/components/editor/ColorGradingPanel";
import { DetailPanel } from "@/components/editor/DetailPanel";
import { OpticsPanel } from "@/components/editor/OpticsPanel";
import { LensBlurPanel } from "@/components/editor/LensBlurPanel";
import { CalibrationPanel } from "@/components/editor/CalibrationPanel";
import type { EditorToolbarProps } from "@/components/editor/EditorToolbar";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import { defaultAdjustments } from "@/features/editor/editor-state";
import type { HistogramGraphProps } from "@/components/editor/HistogramGraph";
import type { RawWhiteBalanceCalibration } from "@/features/editor/white-balance";
import {
  changeLightAdjustments,
  changeCurveAdjustments,
  changeMixerAdjustments,
  changeGradingAdjustments,
  changeCalibrationAdjustments,
  changeDetailAdjustments,
  changeOpticsAdjustments,
  changeLensBlurAdjustments,
} from "@/features/editor/adjustment-commands";
import type { CurveSettings, CurveTool } from "@/features/editor/curves";
import type { MixerSettings, MixerAxis, MixerColorSample } from "@/features/editor/color-mixer";
import {
  createPhotoEditorState,
  updateEditorComponent,
  editorParametersToAdjustments,
  type EditorParameters,
  type PhotoEditorState,
} from "@/features/editor/editor-parameters";

const tools = [
  { value: "adjust", label: "调整", Icon: SlidersHorizontal },
  { value: "crop", label: "裁剪", Icon: Crop },
  { value: "remove", label: "移去", Icon: Eraser },
  { value: "mask", label: "蒙版", Icon: CircleDashed },
] as const;

const scrollablePanel =
  "min-h-0 space-y-2.5 overflow-y-auto overscroll-contain p-2.5 [scrollbar-gutter:stable]";

export function AdjustmentsPanel({
  tool,
  retouchPanel,
  maskPanel,
  maskListFloating = false,
  onToolChange,
  straightening = false,
  onStraighteningChange,
  cropAspect = 1,
  cropGrid = true,
  onCropGridChange,
  onCropChange,
  guiding = false,
  onGuidingChange,
  geometryPreview = true,
  onToggleGeometryPreview,
  id,
  open,
  photo,
  parameters,
  onParametersChange,
  original,
  onToggleOriginal,
  editorActions,
  onAdjustmentsChange,
  editingEnabled = true,
  previewNotice,
  histogram,
  whiteBalance,
  cameraLook,
  onCurvePreview,
  curveTarget,
  onCurveTargetChange,
  curveSampleInput,
  curveTargetPoint,
  onMixerPreview,
  mixerTarget,
  onMixerTargetChange,
  mixerSampledColor,
  onMixerCopy,
  onMixerPaste,
  canPasteMixer,
  onCalibrationPreview,
  onCalibrationCopy,
  onCalibrationPaste,
  canPasteCalibration,
  onGradingPreview,
  onGradingCopy,
  onGradingPaste,
  canPasteGrading,
  detailInspecting,
  detailView,
  onDetailInspectChange,
  onDetailViewChange,
  onDetailMaskPreviewChange,
  onDetailPreview,
  onDetailCopy,
  onDetailPaste,
  canPasteDetails,
  onLensBlurPreview,
  onLensBlurCopy,
  onLensBlurPaste,
  canPasteLensBlur,
  lensBlurPainting,
  lensBlurAspect,
  lensBlurWorkspace,
  onLensBlurWorkspaceChange,
  onOpticsPreview,
  onOpticsCopy,
  onOpticsPaste,
  canPasteOptics,
  opticsGrid,
  onOpticsGridChange,
  opticsSampleTarget,
  onOpticsSampleTargetChange,
}: {
  tool?: string;
  maskPanel?: ReturnType<typeof useMaskWorkspace>["panel"];
  maskListFloating?: boolean;
  retouchPanel?: ReturnType<typeof useRetouch>["panel"];
  onToolChange?: (tool: string) => void;
  straightening?: boolean;
  onStraighteningChange?: (value: boolean) => void;
  cropAspect?: number;
  cropGrid?: boolean;
  onCropGridChange?: (grid: boolean) => void;
  onCropChange?: (value: CropSettings) => void;
  guiding?: boolean;
  onGuidingChange?: (value: boolean) => void;
  geometryPreview?: boolean;
  onToggleGeometryPreview?: () => void;
  id: string;
  open: boolean;
  photo: ProjectPhoto;
  parameters?: PhotoEditorState;
  onParametersChange?: (state: PhotoEditorState) => void;
  original: boolean;
  onToggleOriginal: () => void;
  editorActions?: Pick<EditorToolbarProps, "canExport" | "exporting" | "onExport">;
  onAdjustmentsChange: (patch: Partial<PhotoAdjustments>) => void;
  editingEnabled?: boolean;
  previewNotice?: { text: string; error: boolean };
  histogram?: HistogramGraphProps;
  whiteBalance?: RawWhiteBalanceCalibration | null;
  cameraLook?: import("@/features/editor/camera-look").RawCameraLook | null;
  onCurvePreview?: (curves?: CurveSettings) => void;
  curveTarget?: CurveTool;
  onCurveTargetChange?: (tool?: CurveTool) => void;
  curveSampleInput?: number;
  curveTargetPoint?: { index: number };
  onMixerPreview?: (settings?: MixerSettings) => void;
  mixerTarget?: MixerAxis;
  onMixerTargetChange?: (axis?: MixerAxis) => void;
  mixerSampledColor?: MixerColorSample;
  onMixerCopy?: (settings: MixerSettings) => void;
  onMixerPaste?: () => void;
  canPasteMixer?: boolean;
  onCalibrationPreview?: (settings?: CalibrationSettings) => void;
  onCalibrationCopy?: (settings: CalibrationSettings) => void;
  onCalibrationPaste?: () => void;
  canPasteCalibration?: boolean;
  onGradingPreview?: (settings?: GradingSettings) => void;
  onGradingCopy?: (settings: GradingSettings) => void;
  onGradingPaste?: () => void;
  canPasteGrading?: boolean;
  detailInspecting?: boolean;
  detailView?: DetailView;
  onDetailInspectChange?: (open: boolean) => void;
  onDetailViewChange?: (view: DetailView) => void;
  onDetailMaskPreviewChange?: (mask: boolean) => void;
  onDetailPreview?: (settings?: DetailSettings) => void;
  onDetailCopy?: (settings: DetailSettings) => void;
  onDetailPaste?: () => void;
  canPasteDetails?: boolean;
  onLensBlurPreview?: (settings?: LensBlurSettings) => void;
  onLensBlurCopy?: (settings: LensBlurSettings) => void;
  onLensBlurPaste?: () => void;
  canPasteLensBlur?: boolean;
  lensBlurPainting?: boolean;
  lensBlurAspect?: number;
  lensBlurWorkspace?: LensBlurWorkspace;
  onLensBlurWorkspaceChange?: (patch: Partial<LensBlurWorkspace>) => void;
  onOpticsPreview?: (settings?: OpticsSettings) => void;
  onOpticsCopy?: (settings: OpticsSettings) => void;
  onOpticsPaste?: () => void;
  canPasteOptics?: boolean;
  opticsGrid?: boolean;
  onOpticsGridChange?: (grid: boolean) => void;
  opticsSampleTarget?: "purple" | "green";
  onOpticsSampleTargetChange?: (target?: "purple" | "green") => void;
}) {
  const translateUi = useUiText();
  const exporting = editorActions?.exporting ?? false;
  const exportLabel = exporting ? translateUi("正在导出图片") : translateUi("导出图片");
  const photoKey = `${photo.id}:${photo.assetId ?? ""}`;
  const state = parameters ?? createPhotoEditorState(photo, { whiteBalance, cameraLook });
  const values = state.values;
  const metadata = usePhotoMetadata(photo);
  function storeParameters(next: PhotoEditorState) {
    if (onParametersChange) onParametersChange(next);
    else onAdjustmentsChange(editorParametersToAdjustments(next.values, next.geometry));
  }
  function orient(action: OrientationAction) {
    const geometry = state.geometry ?? defaultGeometry;
    const next = updateEditorComponent(state, "crop", orientCrop(values.crop, action));
    storeParameters({
      ...next,
      geometry: { ...geometry, orientation: changeOrientation(geometry.orientation, action) },
    });
  }
  function changeComponent<K extends keyof EditorParameters>(
    component: K,
    patch: Partial<EditorParameters[K]>,
  ) {
    const next = updateEditorComponent(state, component, { ...values[component], ...patch });
    storeParameters(next);
  }
  return (
    <EditorSidebar id={id} label={translateUi("编辑侧栏")} open={open}>
      <Tabs
        value={tool}
        onValueChange={onToolChange}
        defaultValue={tools[0].value}
        orientation="vertical"
        className="h-full min-h-0 gap-0"
      >
        <div className="order-last flex min-h-0 w-15 shrink-0 flex-col items-center bg-foreground/[0.025] px-2.5 pt-16 pb-2.5 dark:bg-white/[0.025]">
          <div className="flex min-h-0 w-10 flex-1 touch-pan-y flex-col items-center gap-1.5 overflow-x-hidden overflow-y-auto overscroll-contain py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TabsList
              aria-label={translateUi("编辑工具")}
              className="flex w-full shrink-0 justify-start gap-1.5 rounded-none bg-transparent p-0"
            >
              {tools.map(({ value, label, Icon }) => (
                <Tooltip key={value}>
                  <TooltipTrigger asChild>
                    <span className="inline-flex size-9 shrink-0">
                      <TabsTrigger
                        value={value}
                        aria-label={translateUi(label)}
                        className="size-9 flex-none rounded-[10px] p-0 text-muted-foreground group-data-[orientation=vertical]/tabs:w-9 group-data-[orientation=vertical]/tabs:justify-center hover:bg-zinc-200/80 hover:text-foreground group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none data-[state=active]:bg-zinc-200/80 data-[state=active]:text-foreground dark:hover:bg-zinc-800 dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-zinc-800"
                      >
                        <Icon aria-hidden="true" className="size-4.5" strokeWidth={2} />
                      </TabsTrigger>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="left" sideOffset={8}>
                    {translateUi(label)}
                  </TooltipContent>
                </Tooltip>
              ))}
            </TabsList>
            <IconTooltip
              label={original ? translateUi("关闭原图对比") : translateUi("原图对比")}
              side="left"
            >
              <Button
                type="button"
                variant="toolbar"
                size="icon"
                aria-label={translateUi("原图对比")}
                aria-pressed={original}
                data-state={original ? "open" : "closed"}
                disabled={!editingEnabled}
                onClick={onToggleOriginal}
                className="size-9"
              >
                <BeforeAfterIcon aria-hidden="true" className="size-4.5" strokeWidth={2} />
              </Button>
            </IconTooltip>
          </div>
          <IconTooltip label={exportLabel} side="left" className="mt-3">
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={exportLabel}
              aria-haspopup="dialog"
              disabled={!editorActions?.canExport || exporting}
              onClick={() => editorActions?.onExport()}
              className="size-9"
            >
              {exporting ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4.5 animate-spin motion-reduce:animate-none"
                  strokeWidth={2}
                />
              ) : (
                <Download aria-hidden="true" className="size-4.5" strokeWidth={2} />
              )}
            </Button>
          </IconTooltip>
        </div>
        {tools.map(({ value }) => (
          <TabsContent
            key={value}
            value={value}
            className="min-h-0 min-w-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden data-[state=active]:grid"
          >
            <div className="border-b border-foreground/8 px-2.5 pt-2">
              <PhotoHistogram
                key={photoKey}
                metadata={metadata}
                {...histogram}
                linesOnly={value !== "adjust"}
                onPreview={value === "adjust" ? histogram?.onPreview : undefined}
                values={value === "adjust" ? (photo.adjustments ?? defaultAdjustments) : undefined}
                disabled={!editingEnabled}
                onChange={
                  value === "adjust"
                    ? (changes) =>
                        onAdjustmentsChange(changeLightAdjustments(photo.adjustments, changes))
                    : undefined
                }
              />
            </div>
            {value === "crop" && (
              <CropPanel
                straightening={straightening}
                onStraighteningChange={(value) => {
                  if (value) onGuidingChange?.(false);
                  onStraighteningChange?.(value);
                }}
                imageAspect={orientedAspect(state.geometry, cropAspect)}
                onOrient={orient}
                values={values.crop}
                disabled={!editingEnabled}
                onChange={(value) =>
                  onCropChange ? onCropChange(value) : changeComponent("crop", value)
                }
                grid={cropGrid}
                onGridChange={(value) => onCropGridChange?.(value)}
              >
                <GeometryPanel
                  values={state.geometry}
                  sourceAspect={cropAspect}
                  disabled={!editingEnabled}
                  pixels={histogram?.analysis?.pixels}
                  guiding={guiding}
                  preview={geometryPreview}
                  onTogglePreview={() => onToggleGeometryPreview?.()}
                  onGuidingChange={(value) => {
                    if (value) onStraighteningChange?.(false);
                    onGuidingChange?.(value);
                  }}
                  onChange={(geometry) => storeParameters({ ...state, geometry })}
                />
              </CropPanel>
            )}
            {value === "mask" && maskPanel && (
              <div className={scrollablePanel}>
                <MaskPanel
                  panel={maskPanel}
                  disabled={!editingEnabled || original}
                  showList={!maskListFloating}
                />
              </div>
            )}
            {value === "remove" && (
              <div className={scrollablePanel}>
                <RemovePanel
                  settings={values.retouch}
                  onSettingsChange={(settings) =>
                    retouchPanel
                      ? retouchPanel.onSettingsChange("retouch", settings)
                      : changeComponent("retouch", settings)
                  }
                  workspace={retouchPanel?.workspace}
                  onWorkspaceChange={retouchPanel?.onWorkspaceChange}
                  samplingReady={retouchPanel?.samplingReady}
                  canVisualize={retouchPanel?.canVisualize}
                  disabled={!editingEnabled || original}
                />
                <BlemishRemovalPanel
                  settings={values.blemishes}
                  onSettingsChange={(settings) =>
                    retouchPanel
                      ? retouchPanel.onSettingsChange("blemishes", settings)
                      : changeComponent("blemishes", settings)
                  }
                  onDetectDust={retouchPanel?.onDetectDust}
                  dustStatus={retouchPanel?.dustStatus}
                  disabled={!editingEnabled || original}
                />
              </div>
            )}
            {value === "adjust" && (
              <div className={scrollablePanel}>
                {previewNotice && (
                  <p
                    role={previewNotice.error ? "alert" : "status"}
                    className="rounded-lg border border-foreground/8 bg-foreground/3 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground"
                  >
                    {previewNotice.text}
                  </p>
                )}
                <PhotoInfo metadata={metadata} />
                <LightPanel
                  key={`light:${photoKey}`}
                  values={values.light}
                  onChange={(changes) => changeComponent("light", changes)}
                  disabled={!editingEnabled}
                />
                <ColorPanel
                  key={`color:${photoKey}`}
                  values={values.color}
                  defaults={state.defaults.color}
                  onChange={(changes) => changeComponent("color", changes)}
                  raw={photo.isRaw}
                  disabled={!editingEnabled}
                />
                <EffectsPanel
                  key={`effects:${photoKey}`}
                  values={values.effects}
                  onChange={(changes) => changeComponent("effects", changes)}
                  disabled={!editingEnabled}
                />
                <CurvesPanel
                  key={`curves:${photoKey}`}
                  values={values.curves}
                  onChange={(changes) =>
                    onAdjustmentsChange(changeCurveAdjustments(photo.adjustments, changes))
                  }
                  onPreview={(curves) => onCurvePreview?.(curves)}
                  disabled={!editingEnabled}
                  analysis={histogram?.analysis}
                  target={curveTarget}
                  onTargetChange={onCurveTargetChange}
                  sampleInput={curveSampleInput}
                  targetPoint={curveTargetPoint}
                />
                <ColorMixerPanel
                  key={`mixer:${photoKey}`}
                  values={values.mixer}
                  onChange={(changes) =>
                    onAdjustmentsChange(changeMixerAdjustments(photo.adjustments, changes))
                  }
                  onPreview={(settings) => onMixerPreview?.(settings)}
                  disabled={!editingEnabled}
                  target={mixerTarget}
                  onTargetChange={onMixerTargetChange}
                  sampledColor={mixerSampledColor}
                  canTarget={Boolean(histogram?.analysis)}
                  onCopy={onMixerCopy}
                  onPaste={onMixerPaste}
                  canPaste={canPasteMixer}
                />
                <ColorGradingPanel
                  key={`grading:${photoKey}`}
                  values={values.grading}
                  disabled={!editingEnabled}
                  onChange={(changes) =>
                    onAdjustmentsChange(changeGradingAdjustments(photo.adjustments, changes))
                  }
                  onPreview={(settings) => onGradingPreview?.(settings)}
                  onCopy={(settings) => onGradingCopy?.(settings)}
                  onPaste={() => onGradingPaste?.()}
                  canPaste={canPasteGrading}
                />
                <DetailPanel
                  key={`detail:${photoKey}`}
                  values={values.details}
                  inspecting={detailInspecting}
                  view={detailView}
                  onInspectChange={onDetailInspectChange}
                  onViewChange={onDetailViewChange}
                  onMaskPreviewChange={onDetailMaskPreviewChange}
                  disabled={!editingEnabled}
                  original={original}
                  onChange={(changes) =>
                    onAdjustmentsChange(changeDetailAdjustments(photo.adjustments, changes))
                  }
                  onPreview={(settings) => onDetailPreview?.(settings)}
                  onCopy={(settings) => onDetailCopy?.(settings)}
                  onPaste={() => onDetailPaste?.()}
                  canPaste={canPasteDetails}
                />
                <OpticsPanel
                  key={`optics:${photoKey}`}
                  values={values.optics}
                  metadata={photo.metadata}
                  disabled={!editingEnabled}
                  onChange={(changes) =>
                    onAdjustmentsChange(changeOpticsAdjustments(photo.adjustments, changes))
                  }
                  onPreview={(settings) => onOpticsPreview?.(settings)}
                  onCopy={(settings) => onOpticsCopy?.(settings)}
                  onPaste={() => onOpticsPaste?.()}
                  canPaste={canPasteOptics}
                  grid={opticsGrid}
                  onGridChange={(grid) => onOpticsGridChange?.(grid)}
                  sampleTarget={opticsSampleTarget}
                  onSampleTargetChange={(target) => onOpticsSampleTargetChange?.(target)}
                  canSample={Boolean(histogram?.analysis)}
                />
                <LensBlurPanel
                  key={`blur:${photoKey}`}
                  values={values.lensBlur}
                  disabled={!editingEnabled}
                  onChange={(changes) =>
                    onAdjustmentsChange(changeLensBlurAdjustments(photo.adjustments, changes))
                  }
                  onPreview={(settings) => onLensBlurPreview?.(settings)}
                  onCopy={(settings) => onLensBlurCopy?.(settings)}
                  onPaste={() => onLensBlurPaste?.()}
                  canPaste={canPasteLensBlur}
                  painting={lensBlurPainting}
                  aspect={lensBlurAspect}
                  workspace={lensBlurWorkspace ?? { depth: false, size: 12, feather: 70 }}
                  onWorkspaceChange={(patch) => onLensBlurWorkspaceChange?.(patch)}
                />
                <CalibrationPanel
                  key={`calibration:${photoKey}`}
                  values={values.calibration}
                  disabled={!editingEnabled}
                  onChange={(changes) =>
                    onAdjustmentsChange(changeCalibrationAdjustments(photo.adjustments, changes))
                  }
                  onPreview={(settings) => onCalibrationPreview?.(settings)}
                  onCopy={(settings) => onCalibrationCopy?.(settings)}
                  onPaste={() => onCalibrationPaste?.()}
                  canPaste={canPasteCalibration}
                />
              </div>
            )}
            {value === "crop" && (
              <div className="border-t border-foreground/8 px-4 py-3">
                <Button
                  type="button"
                  disabled={!editingEnabled}
                  onClick={() => onToolChange?.("adjust")}
                  className="h-8 w-full rounded-lg text-[11px]"
                >
                  <Check className="size-3.5" />
                  {translateUi("完成裁剪")}
                </Button>
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </EditorSidebar>
  );
}
