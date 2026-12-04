import { encodeAgentPhotoParameters } from "./parameters";
import { expect, it, vi } from "vite-plus/test";
import { createAgentPhotoSession } from "./photoSession";
import {
  applyPhotoParameterEdit,
  attachPhotoEditorState,
  createPhotoEditorState,
} from "@/features/editor/editor-parameters";
import { agentPhoto } from "../../../tests/fixtures/agentPhoto";
import {
  defaultGeometry,
  defaultMaskAdjustments,
  type AgentMaskChange,
  type AgentReply,
  type GeometrySettings,
} from "@rawer/shared";
import { dustStroke } from "@/features/editor/retouch";
import {
  createPhotoEditDocument,
  readPhotoEditDocument,
} from "@/features/editor/photo-edit-document";
import { defaultAdjustments } from "@/features/editor/editor-state";
import { SmartMaskModelRequired, SmartMaskSession } from "@/features/editor/smart-masks";
import type { PhotoMask } from "@/features/editor/masks";

const reply = (exposure: number): AgentReply => ({
  type: "completed",
  requestId: "r",
  conversationId: "c",
  messageCount: 1,
  text: "done",
  model: { providerId: "p", accountId: "a", modelId: "m" },
  lightChanges: { exposure },
});

function dustPixels(hasDust = true): ImageData {
  const width = 100;
  const height = 80;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const light = hasDust && Math.hypot(x - 70, y - 45) <= 2 ? 165 : 204;
      data.set([light, light, light, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data, colorSpace: "srgb" };
}

it("previews existing and generated masks together and saves only the most recent preview as one undo", async () => {
  const existing: PhotoMask = {
    id: "brush",
    name: "画笔蒙版",
    enabled: true,
    inverted: true,
    adjustments: { ...defaultMaskAdjustments, highlights: 15 },
    components: [
      { kind: "brush", operation: "add", points: [{ x: 0.4, y: 0.2 }], radius: 0.05, feather: 0.6 },
    ],
  };
  const base = attachPhotoEditorState({
    id: "photo",
    name: "photo.jpg",
    adjustments: { ...defaultAdjustments, masks: { items: [existing] } },
  });
  const analysis = vi.spyOn(SmartMaskSession.prototype, "analyze").mockResolvedValue({
    width: 4,
    height: 4,
    labels: Uint8Array.of(3, 3, 3, 3, 0, 13, 13, 0, 0, 13, 13, 0, 0, 0, 0, 0),
  });
  let current = base;
  let history: Parameters<typeof applyPhotoParameterEdit>[1];
  const onCommit = vi.fn((changes, baseValues) => {
    const edit = applyPhotoParameterEdit(current, undefined, {
      type: "agent",
      changes,
      baseValues,
    })!;
    current = edit.photo;
    history = edit.history;
  });
  const onPreview = vi.fn();
  const session = createAgentPhotoSession(
    "r",
    { photo: base, getPhoto: () => current, onCommit, onPreview },
    {
      render: async (_photo, _upright, _readPixels, readMaskPixels) => {
        readMaskPixels?.(dustPixels(false));
        return agentPhoto();
      },
      dispose: vi.fn(),
    },
  );
  try {
    const initial = await session.initial();
    expect(initial.masks?.items).toEqual([
      {
        id: "brush",
        name: "画笔蒙版",
        source: "brush",
        enabled: true,
        inverted: true,
        adjustments: existing.adjustments,
      },
    ]);
    const changes: AgentMaskChange[] = [
      { id: "brush", adjustments: { exposure: 0.5 } },
      { kind: "sky", adjustments: { highlights: -20 } },
      { kind: "subject", adjustments: { shadows: 15 } },
      { kind: "background", adjustments: {} },
    ];
    const first = await session.preview({ maskOperations: changes });
    expect(first.masks?.creation).toEqual(
      changes.slice(1).map((change) => ({
        kind: "kind" in change ? change.kind : undefined,
        status: "created",
        id: expect.any(String),
      })),
    );
    expect(first.masks?.items[0].adjustments).toEqual({ ...existing.adjustments, exposure: 0.5 });
    const refined: AgentMaskChange[] = changes.map((change) =>
      "kind" in change && change.kind === "sky"
        ? { ...change, adjustments: { highlights: -35 } }
        : change,
    );
    const second = await session.preview({ maskOperations: refined });
    expect(second.masks?.creation).toEqual(first.masks?.creation);
    expect(second.masks?.items[1].adjustments.highlights).toBe(-35);
    expect(analysis).toHaveBeenCalledOnce();
    expect(current).toBe(base);
    const { lightChanges: _light, ...done } = reply(0);
    expect(() => session.commit({ ...done, maskChanges: changes })).toThrow("蒙版操作与预览不匹配");
    expect(onCommit).not.toHaveBeenCalled();
    session.commit({ ...done, maskChanges: refined });
    expect(onCommit).toHaveBeenCalledOnce();
    expect(current.editorState?.values.masks).toEqual(
      onPreview.mock.lastCall?.[0].photo.editorState.values.masks,
    );
    expect(current.editorState?.values.masks.items[0].components).toEqual(existing.components);
    expect(history?.past).toHaveLength(1);
    const saved = createPhotoEditDocument(current);
    expect(readPhotoEditDocument(base, saved).values.masks).toEqual(
      current.editorState?.values.masks,
    );
    expect(applyPhotoParameterEdit(current, history, { type: "undo" })?.photo.editorState).toEqual(
      base.editorState,
    );
  } finally {
    session.dispose();
    analysis.mockRestore();
  }
});

it.each(["modelRequired", "notFound"] as const)(
  "reports %s without committing a mask",
  async (status) => {
    const analysis = vi.spyOn(SmartMaskSession.prototype, "analyze");
    if (status === "modelRequired") analysis.mockRejectedValue(new SmartMaskModelRequired());
    else analysis.mockResolvedValue({ width: 4, height: 4, labels: new Uint8Array(16) });
    const photo = attachPhotoEditorState({ id: "photo", name: "photo.jpg" });
    const onCommit = vi.fn();
    const session = createAgentPhotoSession(
      "r",
      { photo, getPhoto: () => photo, onCommit },
      {
        render: async (_photo, _upright, _readPixels, readMaskPixels) => {
          readMaskPixels?.(dustPixels(false));
          return agentPhoto();
        },
        dispose: vi.fn(),
      },
    );
    try {
      const masks: AgentMaskChange[] = [{ kind: "sky", adjustments: { exposure: -0.5 } }];
      expect((await session.preview({ maskOperations: masks })).masks).toEqual({
        items: [],
        creation: [{ kind: "sky", status }],
      });
      const { lightChanges: _light, ...done } = reply(0);
      session.commit({ ...done, maskChanges: masks });
      expect(onCommit).not.toHaveBeenCalled();
    } finally {
      session.dispose();
      analysis.mockRestore();
    }
  },
);

it("previews both removal operations using the captured marks, then saves them with color edits in one undo", async () => {
  const existing = dustStroke({ x: 0.2, y: 0.3 }, 0.02);
  const base = attachPhotoEditorState({
    id: "photo",
    name: "photo.jpg",
    adjustments: { ...defaultAdjustments, retouch: { enabled: true, strokes: [existing] } },
  });
  const marks = [dustStroke({ x: 0.8, y: 0.3 }, 0.01)];
  const captured = structuredClone(marks[0]);
  let current = base;
  let history: Parameters<typeof applyPhotoParameterEdit>[1];
  const onCommit = vi.fn((changes, baseValues) => {
    const edited = applyPhotoParameterEdit(current, history, {
      type: "agent",
      changes,
      baseValues,
    })!;
    current = edited.photo;
    history = edited.history;
  });
  const onPreview = vi.fn();
  const onRemovalApplied = vi.fn();
  const read = vi.fn(dustPixels);
  const session = createAgentPhotoSession(
    "r",
    {
      photo: base,
      getPhoto: () => current,
      removalMarks: marks,
      onCommit,
      onPreview,
      onRemovalApplied,
    },
    {
      render: async (photo, _upright, readPixels) => {
        if (readPixels) readPixels(read());
        return {
          ...agentPhoto(),
          parameters: encodeAgentPhotoParameters(createPhotoEditorState(photo).values),
        };
      },
      dispose: vi.fn(),
    },
  );
  marks[0].points[0].x = 0.1;
  expect((await session.initial()).removal).toEqual({ markedCount: 1 });
  expect(read).not.toHaveBeenCalled();
  expect((await session.preview({ removal: { dust: true } })).removal).toEqual({
    markedCount: 1,
    removedDust: 1,
  });
  const removal = { marked: true, dust: true } as const;
  const result = await session.preview({ removal, light: { exposure: 0.7 } });
  expect(result.removal).toEqual({ markedCount: 0, removedDust: 1, removedMarks: 1 });
  expect(read).toHaveBeenCalledOnce();
  expect(result.parameters).not.toHaveProperty("retouch");
  expect(result.parameters).not.toHaveProperty("blemishes");
  const previewed = onPreview.mock.lastCall?.[0].photo.editorState.values;
  expect(previewed.retouch.strokes).toEqual([existing, captured]);
  expect(previewed.blemishes.strokes).toHaveLength(1);
  expect(current).toBe(base);
  expect(onRemovalApplied).not.toHaveBeenCalled();
  expect(() => session.commit({ ...reply(0.7), removalChanges: { marked: true } })).toThrow(
    "预览不匹配",
  );
  expect(onCommit).not.toHaveBeenCalled();
  session.commit({ ...reply(0.7), removalChanges: removal });
  expect(onRemovalApplied).toHaveBeenCalledOnce();
  expect(history?.past).toHaveLength(1);
  const saved = JSON.parse(JSON.stringify(createPhotoEditDocument(current)));
  expect(readPhotoEditDocument(base, saved).values).toEqual(previewed);
  expect(applyPhotoParameterEdit(current, history, { type: "undo" })?.photo.editorState).toEqual(
    base.editorState,
  );
  session.dispose();
});

it("reports zero dust and leaves edit history untouched", async () => {
  const photo = attachPhotoEditorState({ id: "photo", name: "photo.jpg" });
  const onCommit = vi.fn();
  const session = createAgentPhotoSession(
    "r",
    { photo, getPhoto: () => photo, onCommit },
    {
      render: async (_photo, _upright, readPixels) => {
        readPixels?.(dustPixels(false));
        return agentPhoto();
      },
      dispose: vi.fn(),
    },
  );
  await expect(session.preview({ removal: { marked: true } })).rejects.toThrow("没有圈选区域");
  const result = await session.preview({ removal: { dust: true } });
  expect(result.removal).toEqual({ markedCount: 0, removedDust: 0 });
  const { lightChanges: _light, ...done } = reply(0);
  session.commit({ ...done, removalChanges: { dust: true } });
  expect(onCommit).not.toHaveBeenCalled();
  session.dispose();
});
it("renders cumulative drafts without saving and commits all iterations as one undo", async () => {
  const base = attachPhotoEditorState({ id: "p", name: "photo.jpg", isRaw: false });
  let current = base;
  let history: Parameters<typeof applyPhotoParameterEdit>[1];
  const preview = vi.fn();
  const commit = vi.fn((changes, baseValues) => {
    const edited = applyPhotoParameterEdit(current, history, {
      type: "agent",
      changes,
      baseValues,
    })!;
    current = edited.photo;
    history = edited.history;
  });
  const renderer = {
    render: vi.fn(async (photo) => ({
      ...agentPhoto(),
      parameters: encodeAgentPhotoParameters(createPhotoEditorState(photo).values),
    })),
    dispose: vi.fn(),
  };
  const session = createAgentPhotoSession(
    "r",
    { photo: base, getPhoto: () => current, onPreview: preview, onCommit: commit },
    renderer,
  );
  const crop = { x: 0.1, y: 0, width: 0.8, height: 1, angle: 0, aspect: 0.8, locked: true };
  await session.initial();
  expect((await session.preview({ light: { exposure: 0.5 } })).parameters.light.exposure).toBe(0.5);
  const rendered = await session.preview({ light: { exposure: 0.7 }, crop });
  expect(rendered.parameters.light.exposure).toBe(0.7);
  expect(rendered.parameters.crop).toEqual(crop);
  expect(current).toBe(base);
  expect(commit).not.toHaveBeenCalled();
  session.commit({ ...reply(0.7), cropChanges: crop });
  session.dispose();
  expect(commit).toHaveBeenCalledOnce();
  expect(history?.past).toHaveLength(1);
  expect(current.editorState!.values.light.exposure).toBe(0.7);
  expect(current.editorState!.values.crop).toEqual(crop);
  expect(
    applyPhotoParameterEdit(current, history, { type: "undo" })!.photo.editorState.values,
  ).toEqual(base.editorState!.values);
  expect(preview.mock.calls[preview.mock.calls.length - 1]?.[0].photo).toBeUndefined();
  expect(renderer.dispose).toHaveBeenCalledOnce();
});
it("rejects photo changes during asynchronous rendering and never commits a stale result", async () => {
  const base = attachPhotoEditorState({ id: "p", name: "photo.jpg", isRaw: false });
  let current = base;
  let finish!: () => void;
  const commit = vi.fn();
  const renderer = {
    render: vi.fn(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return agentPhoto();
    }),
    dispose: vi.fn(),
  };
  const session = createAgentPhotoSession(
    "r",
    { photo: base, getPhoto: () => current, onCommit: commit },
    renderer,
  );
  const pending = session.initial();
  current = applyPhotoParameterEdit(base, undefined, {
    type: "light",
    changes: { contrast: 10 },
  })!.photo;
  finish();
  await expect(pending).rejects.toThrow("照片已被修改");
  expect(() => session.commit(reply(1))).toThrow("照片已被修改");
  expect(commit).not.toHaveBeenCalled();
  // The state reducer independently protects the final commit from a late edit.
  expect(
    applyPhotoParameterEdit(current, undefined, {
      type: "agent",
      changes: { light: { exposure: 1 } },
      baseValues: base.editorState!.values,
    }),
  ).toBeUndefined();
  session.dispose();
});
it("captures parameter values synchronously and rejects removed photos", async () => {
  const base = attachPhotoEditorState({ id: "p", name: "photo.jpg", isRaw: false });
  const renderer = { render: vi.fn(async () => agentPhoto()), dispose: vi.fn() };
  const session = createAgentPhotoSession(
    "r",
    { photo: base, getPhoto: () => undefined, onCommit: vi.fn() },
    renderer,
  );
  await expect(session.initial()).rejects.toThrow("移除");
  expect(renderer.render).not.toHaveBeenCalled();
  session.dispose();
});

it("previews the resolved geometry, saves it with the crop and protects it from late manual edits", async () => {
  const base = attachPhotoEditorState({ id: "p", name: "photo.jpg" });
  const baseState = createPhotoEditorState(base);
  let current = base;
  const geometry: GeometrySettings = { ...defaultGeometry, upright: "level", vertical: 15 };
  const resolved: GeometrySettings = { ...geometry, correction: [1, 0.1, 0, 0, 1, 0, 0, 0, 1] };
  const crop = { ...baseState.values.crop, x: 0.2, width: 0.6 };
  const onPreview = vi.fn();
  const onCommit = vi.fn((changes, baseValues) => {
    const edit = applyPhotoParameterEdit(current, undefined, {
      type: "agent",
      changes,
      baseValues,
    })!;
    expect(edit.photo.adjustments!.geometry).toEqual(resolved);
    expect(edit.photo.adjustments!.crop).toEqual(crop);
    expect(
      applyPhotoParameterEdit(edit.photo, edit.history, { type: "undo" })!.photo.editorState,
    ).toEqual(baseState);
  });
  const renderer = {
    render: vi.fn(async (photo, analyze) => ({
      ...agentPhoto(),
      parameters: encodeAgentPhotoParameters(photo.editorState.values),
      geometry: analyze ? resolved : photo.editorState.geometry,
    })),
    dispose: vi.fn(),
  };
  const session = createAgentPhotoSession(
    "r",
    { photo: base, getPhoto: () => current, onPreview, onCommit },
    renderer,
  );
  await session.preview({ crop, geometry, resolveUpright: true });
  expect(onPreview.mock.calls[0][0].photo.editorState.geometry).toEqual(resolved);
  session.commit({ ...reply(0), cropChanges: crop, geometryChanges: resolved });
  expect(onCommit).toHaveBeenCalledOnce();
  current = applyPhotoParameterEdit(base, undefined, {
    type: "parameters",
    state: { ...baseState, geometry: { ...defaultGeometry, vertical: 10 } },
  })!.photo;
  expect(() => session.commit(reply(1))).toThrow("照片已被修改");
  expect(onCommit).toHaveBeenCalledOnce();
  session.dispose();
});
