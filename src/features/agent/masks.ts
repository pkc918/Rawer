import { uiText } from "@/i18n/uiText";
import {
  defaultMaskAdjustments,
  maxMasks,
  type AgentMaskChange,
  type AgentMaskPreview,
  type AgentSmartMaskKind,
  type AgentSmartMaskResult,
} from "@rawer/shared";
import { maxMaskFieldBytes } from "@/features/editor/mask-field";
import { validateMasks, type MaskSettings, type SmartMaskShape } from "@/features/editor/masks";
import { createId } from "@/lib/id";
import {
  SmartMaskModelRequired,
  SmartMaskSession,
  smartMaskChoices,
  smartMaskShape,
} from "@/features/editor/smart-masks";

export function maskPreview(
  settings: MaskSettings,
  creation?: AgentSmartMaskResult[],
): AgentMaskPreview | undefined {
  if (!settings.items.length && !creation?.length) return undefined;
  return {
    items: settings.items.map(({ id, name, enabled, inverted, adjustments, components }) => {
      const first = components[0];
      return {
        id,
        name,
        enabled,
        inverted,
        adjustments: { ...adjustments },
        source: first.kind === "smart" || first.kind === "range" ? first.source : first.kind,
      };
    }),
    ...(creation?.length ? { creation } : {}),
  };
}

export function createAgentMaskEditor(readPixels: () => Promise<ImageData>) {
  const model = new SmartMaskSession();
  const analyze = async () => {
    const pixels = await readPixels();
    const timeout = setTimeout(() => model.dispose("智能选区生成超时"), 15_000);
    try {
      return { pixels, scene: await model.analyze(pixels) };
    } finally {
      clearTimeout(timeout);
    }
  };
  let analysis: ReturnType<typeof analyze> | undefined;
  async function select(
    kind: AgentSmartMaskKind,
  ): Promise<
    { shape: SmartMaskShape; id: string } | { status: "notFound" | "modelRequired" | "unavailable" }
  > {
    try {
      const { pixels, scene } = await (analysis ??= analyze());
      const choices = smartMaskChoices(scene, kind, undefined, pixels);
      if (!choices.length) return { status: "notFound" };
      return { shape: smartMaskShape(scene, kind, choices), id: createId() };
    } catch (error) {
      const status = error instanceof SmartMaskModelRequired ? "modelRequired" : "unavailable";
      return { status };
    }
  }
  const selections = new Map<AgentSmartMaskKind, ReturnType<typeof select>>();

  return {
    async prepare(changes: AgentMaskChange[], base: MaskSettings) {
      const items = [...base.items];
      let fieldBytes = items.reduce(
        (total, mask) =>
          total +
          mask.components.reduce(
            (size, component) =>
              size + ("field" in component ? component.field.width * component.field.height : 0),
            0,
          ),
        0,
      );
      const creation: AgentSmartMaskResult[] = [];
      let changed = false;
      for (const change of changes) {
        if ("id" in change) {
          const index = base.items.findIndex((mask) => mask.id === change.id);
          if (index === -1) throw new Error("当前照片中没有要调整的蒙版");
          const mask = items[index];
          items[index] = { ...mask, adjustments: { ...mask.adjustments, ...change.adjustments } };
          changed = true;
          continue;
        }
        const { kind } = change;
        if (items.length >= maxMasks) {
          creation.push({ kind, status: "limit" });
          continue;
        }
        let pending = selections.get(kind);
        if (!pending) {
          pending = select(kind);
          selections.set(kind, pending);
        }
        const selection = await pending;
        if ("status" in selection) {
          creation.push({ kind, status: selection.status });
          continue;
        }
        const { shape, id } = selection;
        const size = shape.field.width * shape.field.height;
        if (fieldBytes + size > maxMaskFieldBytes) {
          creation.push({ kind, status: "limit" });
          continue;
        }
        fieldBytes += size;
        const label = uiText(shape.label ?? "智能蒙版");
        let name = label;
        for (let suffix = 2; items.some((mask) => mask.name === name); suffix++)
          name = `${label} ${suffix}`;
        items.push({
          id,
          name,
          enabled: true,
          inverted: false,
          adjustments: { ...defaultMaskAdjustments, ...change.adjustments },
          components: [{ ...shape, operation: "add" }],
        });
        creation.push({ kind, status: "created", id });
        changed = true;
      }
      const settings = changed ? { items } : undefined;
      if (settings) validateMasks(settings);
      return { settings, creation };
    },
    dispose: () => model.dispose(),
  };
}
