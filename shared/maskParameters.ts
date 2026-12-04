export const maskTools = ["brush", "linear", "radial"] as const;
export const rangeMaskKinds = ["color", "luminance", "depth"] as const;
export const agentSmartMaskKinds = ["subject", "sky", "background"] as const;
export const smartMaskKinds = [...agentSmartMaskKinds, "landscape", "object", "people"] as const;
const maskSources = [...maskTools, ...rangeMaskKinds, ...smartMaskKinds] as const;

export const defaultMaskAdjustments = { exposure: 0, shadows: 0, highlights: 0, saturation: 0 };
export const maskAdjustmentRanges = {
  exposure: [-5, 5],
  shadows: [-100, 100],
  highlights: [-100, 100],
  saturation: [-100, 100],
} as const satisfies Record<keyof typeof defaultMaskAdjustments, readonly [number, number]>;
export const maxMasks = 16;
export const maxMaskLabelLength = 80;

export type MaskAdjustments = typeof defaultMaskAdjustments;
export type AgentSmartMaskKind = (typeof agentSmartMaskKinds)[number];
export type AgentMaskChange =
  | { id: string; adjustments: Partial<MaskAdjustments> }
  | { kind: AgentSmartMaskKind; adjustments: Partial<MaskAdjustments> };
export type AgentMaskSummary = {
  id: string;
  name: string;
  source: (typeof maskSources)[number];
  enabled: boolean;
  inverted: boolean;
  adjustments: MaskAdjustments;
};
export type AgentSmartMaskResult = { kind: AgentSmartMaskKind } & (
  | { status: "created"; id: string }
  | { status: "modelRequired" | "notFound" | "limit" | "unavailable" }
);
export type AgentMaskPreview = { items: AgentMaskSummary[]; creation?: AgentSmartMaskResult[] };

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));
const label = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= maxMaskLabelLength;
const includes = <T extends string>(choices: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (choices as readonly string[]).includes(value);

function validAdjustments(value: unknown, minKeys: number) {
  if (!record(value) || Object.keys(value).length < minKeys) return false;
  return Object.entries(value).every(([key, value]) => {
    if (!Object.hasOwn(maskAdjustmentRanges, key)) return false;
    const [min, max] = maskAdjustmentRanges[key as keyof MaskAdjustments];
    return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  });
}

export function isAgentMaskChanges(value: unknown): value is AgentMaskChange[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > maxMasks + agentSmartMaskKinds.length
  )
    return false;
  const targets = new Set<string>();
  let updates = 0;
  for (const change of value) {
    if (
      !record(change) ||
      Object.keys(change).length !== 2 ||
      !Object.hasOwn(change, "adjustments")
    )
      return false;
    let target: string;
    if (Object.hasOwn(change, "id")) {
      if (!label(change.id) || ++updates > maxMasks || !validAdjustments(change.adjustments, 1))
        return false;
      target = `id:${change.id}`;
    } else {
      if (
        !Object.hasOwn(change, "kind") ||
        !includes(agentSmartMaskKinds, change.kind) ||
        !validAdjustments(change.adjustments, 0)
      )
        return false;
      target = `kind:${change.kind}`;
    }
    if (targets.has(target)) return false;
    targets.add(target);
  }
  return true;
}

export function isAgentMaskPreview(value: unknown): value is AgentMaskPreview {
  if (
    !record(value) ||
    Object.keys(value).some((key) => key !== "items" && key !== "creation") ||
    !Array.isArray(value.items) ||
    value.items.length > maxMasks
  )
    return false;
  const sources = new Map<string, unknown>();
  for (const item of value.items) {
    if (
      !record(item) ||
      Object.keys(item).length !== 6 ||
      !label(item.id) ||
      sources.has(item.id) ||
      !label(item.name) ||
      !includes(maskSources, item.source) ||
      typeof item.enabled !== "boolean" ||
      typeof item.inverted !== "boolean" ||
      !validAdjustments(item.adjustments, Object.keys(maskAdjustmentRanges).length)
    )
      return false;
    sources.set(item.id, item.source);
  }
  if (value.creation === undefined) return true;
  if (!Array.isArray(value.creation) || value.creation.length > agentSmartMaskKinds.length)
    return false;
  const kinds = new Set<unknown>();
  for (const result of value.creation) {
    if (!record(result) || !includes(agentSmartMaskKinds, result.kind) || kinds.has(result.kind))
      return false;
    if (result.status === "created") {
      if (
        Object.keys(result).length !== 3 ||
        !label(result.id) ||
        sources.get(result.id) !== result.kind
      )
        return false;
    } else if (
      Object.keys(result).length !== 2 ||
      !includes(["modelRequired", "notFound", "limit", "unavailable"], result.status)
    ) {
      return false;
    }
    kinds.add(result.kind);
  }
  return true;
}
