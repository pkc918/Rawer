import { mergeGradingChanges } from "@rawer/shared";
import type { AgentParameterChanges, LightParameters, AgentPhotoParameters } from "@rawer/shared";
import { mergeMixerChanges } from "@rawer/shared";
import { applyColorChanges } from "./color-parameters";
import type { GeometrySettings } from "./geometry";
import { resolveCrop } from "./crop";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import type { RawPreviewInfo } from "./raw-engine";
import type { RawParameters } from "./raw-parameters";
import { engineAdjustments } from "./adjustments";
import { rawTemperatureKelvin, rawTint, type WhiteBalanceCoordinates } from "./white-balance";
import { resolveCurves } from "./curves";
import { resolveMixer } from "./color-mixer";
import { resolveGrading } from "./color-grading";
import { resolveDetails } from "./details";
import { resolveOptics } from "./optics";
import { resolveLensBlur } from "./lens-blur";
import { resolveRetouch, type RetouchSettings } from "./retouch";
import { defaultMasks, sameMasks, validateMasks, type MaskSettings } from "./masks";
import { resolveCalibration } from "./calibration";

export type { LightParameters, EffectsParameters } from "@rawer/shared";
export type { ColorParameters } from "@rawer/shared";
/** One object per editor component. Flat PhotoAdjustments is a render/legacy adapter. */
export type EditorParameters = AgentPhotoParameters & {
  masks: MaskSettings;
  retouch: RetouchSettings;
  blemishes: RetouchSettings;
};
export type PhotoEditorState = {
  schemaVersion: 1 | 2;
  source: {
    assetKey: string;
    initialized: boolean;
    whiteBalance:
      | "camera-calibration"
      | "rawler-coefficients"
      | "photocraft-coefficients"
      | "relative"
      | "unavailable";
    rawParameters?: RawParameters;
    whiteBalanceCoordinates?: WhiteBalanceCoordinates;
    profile: "camera-matched" | "basic" | "pending";
  };
  defaults: EditorParameters;
  values: EditorParameters;
  geometry?: GeometrySettings;
};
type PhotoSource = Pick<ProjectPhoto, "id" | "assetId" | "isRaw" | "adjustments" | "editorState">;
type Parsed = Pick<RawPreviewInfo, "whiteBalance" | "cameraLook" | "rawParameters">;

function groups(values?: PhotoAdjustments): EditorParameters {
  const p = engineAdjustments(values);
  return {
    light: {
      exposure: p.exposure,
      contrast: p.contrast,
      highlights: p.highlights,
      shadows: p.shadows,
      whites: p.whites,
      blacks: p.blacks,
    },
    color: {
      whiteBalance: "as-shot",
      temperatureScale: "relative",
      temperature: 0,
      tint: 0,
      saturation: p.saturation,
      vibrance: p.vibrance,
    },
    effects: {
      texture: p.texture,
      clarity: p.clarity,
      dehaze: p.dehaze,
      vignette: p.vignette,
      grain: p.grain,
      grainSize: p.grainSize,
      grainRoughness: p.grainRoughness,
    },
    curves: resolveCurves(p.curves),
    mixer: resolveMixer(p.mixer),
    grading: resolveGrading(p.grading),
    details: resolveDetails(p.details),
    optics: resolveOptics(p.optics),
    lensBlur: resolveLensBlur(p.lensBlur),
    calibration: resolveCalibration(p.calibration),
    crop: resolveCrop(p.crop),
    masks: p.masks ?? defaultMasks,
    retouch: resolveRetouch(p.retouch),
    blemishes: resolveRetouch(p.blemishes),
  };
}

function legacyValues(photo: PhotoSource, defaults: EditorParameters) {
  const p = engineAdjustments(photo.adjustments);
  const values = groups(p);
  const custom =
    p.temperatureKelvin !== undefined ||
    p.tintAbsolute !== undefined ||
    p.temperature !== 0 ||
    p.tint !== 0;
  values.color = { ...defaults.color, saturation: p.saturation, vibrance: p.vibrance };
  if (custom) {
    values.color.whiteBalance = "custom";
    if (photo.isRaw) {
      values.color.temperature = rawTemperatureKelvin(p) ?? p.temperatureKelvin ?? null;
      values.color.tint = rawTint(p) ?? p.tintAbsolute ?? null;
      if (p.tintAbsolute === undefined)
        values.color.legacyWhiteBalance = {
          temperature: p.temperature,
          tint: p.tint,
          temperatureKelvin: p.temperatureKelvin,
        };
    } else {
      values.color.temperature = p.temperature;
      values.color.tint = p.tint;
    }
  }
  return values;
}

/** Retain only user differences when parsed defaults become available/refreshed. */
function rebase(oldDefaults: unknown, oldValues: unknown, nextDefaults: unknown): unknown {
  if (JSON.stringify(oldDefaults) === JSON.stringify(oldValues))
    return structuredClone(nextDefaults);
  if (
    oldDefaults &&
    oldValues &&
    nextDefaults &&
    typeof oldDefaults === "object" &&
    typeof oldValues === "object" &&
    typeof nextDefaults === "object" &&
    !Array.isArray(oldDefaults) &&
    !Array.isArray(oldValues) &&
    !Array.isArray(nextDefaults)
  ) {
    return Object.fromEntries(
      [...new Set([...Object.keys(nextDefaults), ...Object.keys(oldValues)])].map((key) => [
        key,
        rebase(
          Reflect.get(oldDefaults, key),
          Reflect.get(oldValues, key),
          Reflect.get(nextDefaults, key),
        ),
      ]),
    );
  }
  return structuredClone(oldValues);
}

export function createPhotoEditorState(photo: PhotoSource, parsed?: Parsed): PhotoEditorState {
  const assetKey = photo.assetId ?? photo.id;
  const previous = photo.editorState;
  if (previous && ![1, 2].includes(previous.schemaVersion))
    throw new Error("照片的编辑参数结构版本暂不支持");
  if (previous && previous.source.assetKey !== assetKey)
    throw new Error("照片的编辑参数与原片不匹配");
  const inferred =
    previous?.source.whiteBalance === "camera-calibration" ||
    previous?.source.profile === "camera-matched" ||
    (previous && String(previous.defaults.color.temperatureScale) === "unavailable");
  if (
    previous?.schemaVersion === 2 &&
    !inferred &&
    !parsed &&
    previous.values.masks &&
    previous.defaults.masks &&
    previous.values.crop &&
    previous.defaults.crop &&
    previous.values.retouch &&
    previous.defaults.retouch &&
    previous.values.blemishes &&
    previous.defaults.blemishes
  )
    return previous;
  const defaults = groups();
  const coordinates = parsed
    ? (parsed.whiteBalance?.asShot ?? undefined)
    : previous?.source.whiteBalanceCoordinates;
  if (photo.isRaw)
    defaults.color = {
      ...defaults.color,
      temperatureScale: "kelvin",
      temperature: coordinates?.temperature ?? null,
      tint: coordinates?.tint ?? null,
    };
  const rawParameters = parsed?.rawParameters ?? previous?.source.rawParameters;
  const geometry = previous ? previous.geometry : photo.adjustments?.geometry;
  const state: PhotoEditorState = {
    schemaVersion: 2,
    ...(geometry ? { geometry } : {}),
    source: {
      assetKey,
      initialized: !photo.isRaw || Boolean(rawParameters) || Boolean(coordinates),
      rawParameters,
      ...(photo.isRaw && coordinates ? { whiteBalanceCoordinates: coordinates } : {}),
      whiteBalance: photo.isRaw
        ? rawParameters || coordinates
          ? "photocraft-coefficients"
          : "unavailable"
        : "relative",
      profile: "basic",
    },
    defaults,
    // Remove old computed defaults while preserving actual user differences.
    values: previous
      ? {
          ...(rebase(
            { ...previous.defaults, masks: undefined },
            { ...previous.values, masks: undefined },
            defaults,
          ) as EditorParameters),
          masks: previous.values.masks ?? defaultMasks,
        }
      : legacyValues(photo, defaults),
  };
  if (photo.isRaw) state.values.color.temperatureScale = "kelvin";
  const legacy = state.values.color.legacyWhiteBalance;
  if (legacy) {
    // Only explicit saved inputs may populate the controls; never infer source values.
    state.values.color.temperature = legacy.temperatureKelvin ?? null;
    state.values.color.tint = legacy.tintAbsolute ?? null;
  }
  return state;
}

export function editorParametersToAdjustments(
  values: EditorParameters,
  geometry?: GeometrySettings,
): PhotoAdjustments {
  const { color } = values;
  let wb: Partial<PhotoAdjustments> = { temperature: 0, tint: 0 };
  if (color.whiteBalance === "custom") {
    if (color.legacyWhiteBalance) wb = { ...color.legacyWhiteBalance };
    else if (color.temperatureScale === "kelvin")
      wb = {
        temperature: 0,
        tint: 0,
        temperatureKelvin: color.temperature ?? undefined,
        tintAbsolute: color.tint ?? undefined,
      };
    else wb = { temperature: color.temperature ?? 0, tint: color.tint ?? 0 };
  }
  return engineAdjustments({
    ...values.light,
    ...values.effects,
    ...wb,
    saturation: color.saturation,
    vibrance: color.vibrance,
    curves: values.curves,
    mixer: values.mixer,
    grading: values.grading,
    details: values.details,
    optics: values.optics,
    lensBlur: values.lensBlur,
    calibration: values.calibration,
    crop: resolveCrop(values.crop),
    ...(values.masks?.items.length ? { masks: values.masks } : {}),
    retouch: resolveRetouch(values.retouch),
    blemishes: resolveRetouch(values.blemishes),
    ...(geometry ? { geometry } : {}),
  });
}

export function updatePhotoEditorState(
  state: PhotoEditorState,
  adjustments: PhotoAdjustments,
): PhotoEditorState {
  // Convert the render adapter back into component objects while retaining the
  // immutable parsed defaults. Source coordinates are used only for display.
  const values = legacyValues(
    {
      id: state.source.assetKey,
      isRaw: state.defaults.color.temperatureScale === "kelvin",
      adjustments,
    },
    state.defaults,
  );
  if (values.color.whiteBalance === "custom" && values.color.temperatureScale === "kelvin") {
    values.color.temperature = adjustments.temperatureKelvin ?? state.values.color.temperature;
    values.color.tint = adjustments.tintAbsolute ?? state.values.color.tint;
  }
  const geometry = adjustments.geometry ?? state.geometry;
  return { ...state, values, ...(geometry ? { geometry } : {}) };
}

export function updateEditorComponent<K extends keyof EditorParameters>(
  state: PhotoEditorState,
  component: K,
  values: EditorParameters[K],
): PhotoEditorState {
  const next = {
    ...state,
    values: {
      ...state.values,
      [component]: component === "masks" ? values : structuredClone(values),
    },
  };
  if (component === "masks") validateMasks(values as MaskSettings);
  else editorParametersToAdjustments(next.values, next.geometry);
  return next;
}

export function attachPhotoEditorState(photo: ProjectPhoto): ProjectPhoto {
  const editorState = createPhotoEditorState(photo);
  return {
    ...photo,
    editorState,
    adjustments: editorParametersToAdjustments(editorState.values, editorState.geometry),
  };
}

export type PhotoEditSnapshot = EditorParameters & { geometry?: GeometrySettings };
export type AgentEditorChanges = Omit<AgentParameterChanges, "removal" | "maskOperations"> &
  Partial<Pick<EditorParameters, "retouch" | "blemishes" | "masks">>;

function editSnapshot(values: EditorParameters, geometry?: GeometrySettings): PhotoEditSnapshot {
  return geometry ? { ...values, geometry } : values;
}

export function photoEditSnapshot(state: PhotoEditorState): PhotoEditSnapshot {
  return editSnapshot(state.values, state.geometry);
}

export type ParameterHistory = {
  past: PhotoEditSnapshot[];
  present: PhotoEditSnapshot;
  future: PhotoEditSnapshot[];
};
export type ParameterAction =
  | { type: "adjust"; adjustments: PhotoAdjustments }
  | { type: "parameters"; state: PhotoEditorState }
  | { type: "light"; changes: Partial<LightParameters> }
  | { type: "agent"; changes: AgentEditorChanges; baseValues?: PhotoEditSnapshot }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset" };
export function applyPhotoParameterEdit(
  photo: ProjectPhoto,
  history: ParameterHistory | undefined,
  action: ParameterAction,
) {
  let state = createPhotoEditorState(photo);
  if (
    action.type === "agent" &&
    action.baseValues &&
    JSON.stringify(photoEditSnapshot(state)) !== JSON.stringify(action.baseValues)
  )
    return undefined;
  const previous = history ?? {
    past: [],
    present: photoEditSnapshot(state),
    future: [],
  };
  let next = previous;
  let adjustments: PhotoAdjustments | undefined;
  if (action.type === "undo") {
    const value = previous.past[previous.past.length - 1];
    if (value)
      next = {
        past: previous.past.slice(0, -1),
        present: value,
        future: [previous.present, ...previous.future],
      };
  } else if (action.type === "redo") {
    const value = previous.future[0];
    if (value)
      next = {
        past: [...previous.past, previous.present],
        present: value,
        future: previous.future.slice(1),
      };
  } else {
    if (action.type === "parameters") {
      if (action.state.source.assetKey !== state.source.assetKey)
        throw new Error("编辑参数不能跨原片初始化");
      state = { ...state, source: action.state.source, defaults: action.state.defaults };
    }
    const values =
      action.type === "reset"
        ? state.defaults
        : action.type === "parameters"
          ? action.state.values
          : action.type === "light"
            ? { ...state.values, light: { ...state.values.light, ...action.changes } }
            : action.type === "agent"
              ? {
                  ...state.values,
                  masks: action.changes.masks ?? state.values.masks,
                  retouch: action.changes.retouch ?? state.values.retouch,
                  blemishes: action.changes.blemishes ?? state.values.blemishes,
                  grading: action.changes.grading
                    ? mergeGradingChanges(state.values.grading, action.changes.grading)
                    : state.values.grading,
                  details: { ...state.values.details, ...action.changes.details },
                  optics: { ...state.values.optics, ...action.changes.optics },
                  lensBlur: { ...state.values.lensBlur, ...action.changes.lensBlur },
                  calibration: { ...state.values.calibration, ...action.changes.calibration },
                  crop: action.changes.crop ?? state.values.crop,
                  light: { ...state.values.light, ...action.changes.light },
                  effects: { ...state.values.effects, ...action.changes.effects },
                  mixer: action.changes.mixer
                    ? mergeMixerChanges(state.values.mixer, action.changes.mixer)
                    : state.values.mixer,
                  curves: {
                    ...state.values.curves,
                    ...action.changes.curves,
                    parametric: {
                      ...state.values.curves.parametric,
                      ...action.changes.curves?.parametric,
                    },
                  },
                  color: action.changes.color
                    ? applyColorChanges(
                        state.values.color,
                        state.defaults.color,
                        action.changes.color,
                      )
                    : state.values.color,
                }
              : updatePhotoEditorState(state, action.adjustments).values;
    const geometry =
      action.type === "reset"
        ? undefined
        : action.type === "parameters"
          ? action.state.geometry
          : action.type === "adjust"
            ? (action.adjustments.geometry ?? state.geometry)
            : action.type === "agent"
              ? (action.changes.geometry ?? state.geometry)
              : state.geometry;
    adjustments = editorParametersToAdjustments(values, geometry);
    const present = editSnapshot(values, geometry);
    const { masks, ...rest } = present;
    const { masks: previousMasks, ...previousRest } = previous.present;
    if (
      (masks !== previousMasks && !sameMasks(masks, previousMasks)) ||
      JSON.stringify(rest) !== JSON.stringify(previousRest)
    )
      next = {
        past: [...previous.past, previous.present],
        present: { ...present, ...structuredClone(rest) },
        future: [],
      };
  }
  if (next === previous) return undefined;
  const { geometry, ...values } = next.present;
  state = { ...state, values };
  if (geometry) state.geometry = geometry;
  else delete state.geometry;
  return {
    history: next,
    photo: {
      ...photo,
      editorState: state,
      adjustments: adjustments ?? editorParametersToAdjustments(state.values, state.geometry),
    },
  };
}

export function initializePhotoEditor(
  photo: ProjectPhoto,
  parsed: Parsed,
  history?: ParameterHistory,
) {
  const old = createPhotoEditorState(photo);
  const next = createPhotoEditorState({ ...photo, editorState: old }, parsed);
  if (JSON.stringify(old) === JSON.stringify(next) && photo.editorState) return undefined;
  const rebaseSnapshot = ({ masks, ...values }: PhotoEditSnapshot): PhotoEditSnapshot => ({
    ...(rebase({ ...old.defaults, masks: undefined }, values, {
      ...next.defaults,
      masks: undefined,
    }) as PhotoEditSnapshot),
    masks,
  });
  return {
    photo: {
      ...photo,
      editorState: next,
      adjustments: editorParametersToAdjustments(next.values, next.geometry),
    },
    history: history
      ? {
          past: history.past.map(rebaseSnapshot),
          present: photoEditSnapshot(next),
          future: history.future.map(rebaseSnapshot),
        }
      : undefined,
  };
}
