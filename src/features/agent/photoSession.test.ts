import { encodeAgentPhotoParameters } from "./parameters";
import { expect, it, vi } from "vite-plus/test";
import { createAgentPhotoSession } from "./photoSession";
import {
  applyPhotoParameterEdit,
  attachPhotoEditorState,
  createPhotoEditorState,
} from "@/features/editor/editor-parameters";
import { agentPhoto } from "../../../tests/fixtures/agentPhoto";
import { defaultGeometry, type AgentReply, type GeometrySettings } from "@rawer/shared";

const reply = (exposure: number): AgentReply => ({
  type: "completed",
  requestId: "r",
  conversationId: "c",
  messageCount: 1,
  text: "done",
  model: { providerId: "p", accountId: "a", modelId: "m" },
  lightChanges: { exposure },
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
