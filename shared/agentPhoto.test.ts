import { expect, it } from "vite-plus/test";
import {
  isAgentPhotoSnapshot,
  isAgentParameterChanges,
  isAgentPreviewChanges,
} from "./agentPhoto.ts";
import { defaultGeometry } from "./geometryParameters.ts";
import { agentPhoto } from "../tests/fixtures/agentPhoto.ts";
import { parseRequest } from "../agent/ipc/parseRequest.ts";
import { defaultMaskAdjustments, type AgentMaskSummary } from "./maskParameters.ts";

it("accepts complete bitmap and RAW parameter snapshots", () => {
  const photo = agentPhoto();
  expect(isAgentPhotoSnapshot(photo)).toBe(true);
  photo.sourceAspect = 1.5;
  photo.geometry = { ...defaultGeometry, orientation: { turns: 1, flipX: true, flipY: false } };
  photo.isRaw = true;
  photo.parameters.color.temperatureScale = "kelvin";
  photo.parameters.color.temperature = null;
  photo.parameters.color.tint = null;
  expect(isAgentPhotoSnapshot(photo)).toBe(true);
});
it.each([
  (p: ReturnType<typeof agentPhoto>) => {
    p.image.dataBase64 = "not-an-image";
  },
  (p) => {
    p.image.width = 1601;
  },
  (p) => {
    p.image.height = 0;
  },
  (p) => {
    p.isRaw = true;
  },
  (p) => {
    p.parameters.light.exposure = 6;
  },
  (p) => {
    p.parameters.effects.grain = -1;
  },
  (p) => {
    p.parameters.color.temperature = NaN;
  },
  (p) => {
    p.parameters.optics = { ...p.parameters.optics, profileEnabled: true };
  },
  (p) => {
    p.parameters.lensBlur.source = "map";
  },
  (p) => {
    p.parameters.curves.rgb[1].x = 0;
  },
  (p) => {
    p.parameters.mixer.red.saturation = 101;
  },
  (p) => {
    p.parameters.grading.shadows.hue = 360;
  },
  (p) => {
    p.parameters.details = { ...p.parameters.details, radius: 0 };
  },
  (p) => {
    p.parameters.calibration.shadowTint = Infinity;
  },
  (p) => {
    p.parameters.crop.width = 0;
  },
  (p) => {
    p.sourceAspect = 0;
  },
  (p) => {
    p.geometry = { ...defaultGeometry, scale: 151 };
  },
  (p) => {
    p.renderedCrop = { ...p.parameters.crop, x: 0.5 };
  },
  (p) => {
    p.removal = { markedCount: 129 };
  },
  (p) => {
    p.analysis!.regions[0].row = 2;
  },
])("rejects invalid photo inputs before a generation request is accepted", (mutate) => {
  const photo = agentPhoto();
  mutate(photo);
  expect(isAgentPhotoSnapshot(photo)).toBe(false);
  const parsed = parseRequest(
    JSON.stringify({
      type: "generate",
      connection: { apiKey: "secret", baseURL: "https://example.test/v1" },
      request: {
        type: "send",
        requestId: "r",
        conversationId: "c",
        photoId: "p",
        prompt: "adjust",
        model: { providerId: "p", accountId: "a", modelId: "m" },
        teachingMode: false,
        attachments: [],
        photo,
      },
    }),
  );
  expect(parsed).toEqual({ command: null, requestId: "r" });
});

it("accepts bounded analysis and rejects malformed or mismatched metrics", () => {
  const photo = agentPhoto();
  expect(photo.analysis).toBeDefined();
  expect(isAgentPhotoSnapshot(photo)).toBe(true);
  const withoutAnalysis = agentPhoto();
  delete withoutAnalysis.analysis;
  expect(isAgentPhotoSnapshot(withoutAnalysis)).toBe(true);

  const invalid = [
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      frame: { ...analysis.frame, width: analysis.frame.width + 1 },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      histogram: { ...analysis.histogram, luma: analysis.histogram.luma.slice(1) },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      histogram: { ...analysis.histogram, luma: analysis.histogram.luma.map(() => 4) },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      histogram: { ...analysis.histogram, p95: analysis.histogram.p50 - 1 },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      clipping: { ...analysis.clipping, highlightsPct: 101 },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      whiteBalance: { ...analysis.whiteBalance, cast: "green" },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      whiteBalance: { ...analysis.whiteBalance, samplePct: -1 },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      detail: { ...analysis.detail, noise: Number.NaN },
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      regions: analysis.regions.slice(0, 8),
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      regions: analysis.regions.map((region, index) =>
        index === 0 ? { ...region, row: 2 } : region,
      ),
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({
      ...analysis,
      regions: analysis.regions.map((region, index) =>
        index === 0 ? { ...region, extra: 1 } : region,
      ),
    }),
    (analysis: NonNullable<typeof photo.analysis>) => ({ ...analysis, extra: true }),
  ];
  for (const mutate of invalid)
    expect(isAgentPhotoSnapshot({ ...photo, analysis: mutate(photo.analysis!) })).toBe(false);
});

it("accepts only bounded removal counts and explicit operations", () => {
  const photo = agentPhoto();
  expect(isAgentPhotoSnapshot({ ...photo, removal: { markedCount: 1, removedDust: 0 } })).toBe(
    true,
  );
  for (const removal of [
    {},
    { removedDust: 1 },
    { markedCount: 1, removedMarks: -1 },
    { markedCount: 2, points: [] },
  ])
    expect(isAgentPhotoSnapshot({ ...photo, removal })).toBe(false);
  expect(isAgentPreviewChanges({ removal: { dust: true, marked: true } })).toBe(true);
  for (const removal of [{}, { marked: false }, { dust: true, points: [] }])
    expect(isAgentPreviewChanges({ removal })).toBe(false);
});

it("accepts compact mask summaries and bounded operations, and rejects pixel data and duplicate targets", () => {
  const item: AgentMaskSummary = {
    id: "mask",
    name: "天空",
    source: "sky",
    enabled: true,
    inverted: false,
    adjustments: defaultMaskAdjustments,
  };
  const creation = [{ kind: "sky", status: "created", id: "mask" }];
  const photo = agentPhoto();
  expect(isAgentPhotoSnapshot({ ...photo, masks: { items: [item], creation } })).toBe(true);
  for (const masks of [
    { items: [item, item] },
    { items: [{ ...item, components: [] }] },
    { items: [{ ...item, adjustments: { exposure: 0 } }] },
    { items: [item], creation: [{ ...creation[0], id: "unknown" }] },
  ])
    expect(isAgentPhotoSnapshot({ ...photo, masks })).toBe(false);
  const edit = { id: "mask", adjustments: { exposure: 0 } };
  expect(
    isAgentPreviewChanges({ maskOperations: [edit, { kind: "background", adjustments: {} }] }),
  ).toBe(true);
  for (const masks of [
    [],
    [edit, edit],
    [{ id: "mask", adjustments: {} }],
    [{ kind: "people", adjustments: {} }],
    [{ kind: "sky", adjustments: { exposure: 5.1 } }],
    [{ kind: "sky", adjustments: {}, field: {} }],
  ])
    expect(isAgentPreviewChanges({ maskOperations: masks })).toBe(false);
});

it("allows Upright analysis only for an active geometry preview", () => {
  const geometry = { ...defaultGeometry, upright: "auto" };
  expect(isAgentPreviewChanges({ geometry, resolveUpright: true })).toBe(true);
  expect(isAgentPreviewChanges({ geometry: defaultGeometry, resolveUpright: true })).toBe(false);
  expect(isAgentPreviewChanges({ resolveUpright: true })).toBe(false);
  expect(isAgentParameterChanges({ geometry, resolveUpright: true })).toBe(false);
  expect(isAgentParameterChanges({ geometry: { ...geometry, rotate: 11 } })).toBe(false);
});
it("rejects unknown, empty and non-finite patches before rendering", () => {
  for (const value of [
    {},
    { light: {} },
    { crop: {} },
    { crop: { ...agentPhoto().parameters.crop, x: 0.1 } },
    { light: { exposure: NaN } },
    { mixer: { red: {} } },
    { color: { saturation: 101 } },
  ])
    expect(isAgentParameterChanges(value)).toBe(false);
  expect(isAgentParameterChanges({ light: { exposure: 1 }, details: { enabled: false } })).toBe(
    true,
  );
  expect(isAgentParameterChanges({ crop: agentPhoto().parameters.crop })).toBe(true);
});
