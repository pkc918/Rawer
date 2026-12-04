import {
  isAgentPhotoSnapshot,
  type AgentMaskChange,
  type AgentRemovalChanges,
  type AgentPreviewChanges,
  type AgentPhotoSnapshot,
  type AgentReply,
} from "@rawer/shared";
import type { ProjectPhoto } from "@/features/projects/types";
import {
  applyPhotoParameterEdit,
  createPhotoEditorState,
  editorParametersToAdjustments,
  photoEditSnapshot,
  type AgentEditorChanges,
  type PhotoEditSnapshot,
} from "@/features/editor/editor-parameters";
import { prepareAgentParameterChanges } from "./parameters";
import { AgentPreviewRenderer } from "./previewRenderer";
import { prepareRemoval } from "./removal";
import { createAgentMaskEditor, maskPreview } from "./masks";
import type { RetouchStroke } from "@/features/editor/retouch";

export type AgentPhotoPreview = {
  photoId: string;
  requestId: string;
  baseValues: PhotoEditSnapshot;
  photo?: ProjectPhoto;
};
export type AgentPhotoOptions = {
  photo: ProjectPhoto;
  getPhoto: (id: string) => ProjectPhoto | undefined;
  removalMarks?: readonly RetouchStroke[];
  onRemovalApplied?: () => void;
  onPreview?: (event: AgentPhotoPreview) => void;
  onCommit: (changes: AgentEditorChanges, baseValues: PhotoEditSnapshot) => void;
};
function sameRemoval(a?: AgentRemovalChanges, b?: AgentRemovalChanges) {
  return a?.dust === b?.dust && a?.marked === b?.marked;
}
export function matchesPhotoValues(photo: ProjectPhoto, values: PhotoEditSnapshot): boolean {
  return (
    JSON.stringify(photoEditSnapshot(createPhotoEditorState(photo))) === JSON.stringify(values)
  );
}
export function createAgentPhotoSession(
  requestId: string,
  options: AgentPhotoOptions,
  renderer: Pick<AgentPreviewRenderer, "render" | "dispose"> = new AgentPreviewRenderer(),
) {
  const state = structuredClone(createPhotoEditorState(options.photo));
  const marks = structuredClone(options.removalMarks ?? []);
  const baseValues = photoEditSnapshot(state);
  const base = {
    ...options.photo,
    editorState: state,
    adjustments: editorParametersToAdjustments(state.values, state.geometry),
  };
  const check = () => {
    const current = options.getPhoto(base.id);
    if (!current || current.assetId !== base.assetId || !matchesPhotoValues(current, baseValues))
      throw new Error("照片已被修改或移除，请基于最新效果重新发送");
  };
  let lastRemoval:
    | { operation: AgentRemovalChanges; draft: Awaited<ReturnType<typeof prepareRemoval>> }
    | undefined;
  const maskEditor = createAgentMaskEditor(async () => {
    let pixels: ImageData | undefined;
    await renderer.render(base, false, undefined, (value) => {
      pixels = value;
    });
    if (!pixels) throw new Error("无法读取照片选区");
    return pixels;
  });
  let lastMasks:
    | { changes: AgentMaskChange[]; draft: Awaited<ReturnType<typeof maskEditor.prepare>> }
    | undefined;
  let sourcePixels: ImageData | undefined;
  async function readPixels() {
    if (!sourcePixels)
      await renderer.render(base, false, (pixels) => {
        sourcePixels = pixels;
      });
    if (!sourcePixels) throw new Error("无法获取污点检测所需的照片像素");
    return sourcePixels;
  }
  const markedStatus = marks.length ? { markedCount: marks.length } : undefined;
  return {
    async initial() {
      check();
      const rendered = await renderer.render(base);
      const masks = maskPreview(state.values.masks);
      const snapshot = {
        ...rendered,
        ...(markedStatus ? { removal: markedStatus } : {}),
        ...(masks ? { masks } : {}),
      };
      check();
      if (!isAgentPhotoSnapshot(snapshot)) throw new Error("当前照片预览无效");
      return snapshot;
    },
    async preview({
      resolveUpright,
      removal,
      maskOperations,
      ...changes
    }: AgentPreviewChanges): Promise<AgentPhotoSnapshot> {
      check();
      const draft = removal
        ? lastRemoval && sameRemoval(lastRemoval.operation, removal)
          ? lastRemoval.draft
          : await prepareRemoval(removal, state.values, marks, readPixels)
        : undefined;
      const maskDraft =
        maskOperations && (await maskEditor.prepare(maskOperations, state.values.masks));
      const edits = {
        ...changes,
        ...draft?.changes,
        ...(maskDraft?.settings ? { masks: maskDraft.settings } : {}),
      };
      let next =
        applyPhotoParameterEdit(base, undefined, { type: "agent", changes: edits })?.photo ?? base;
      const rendered = await renderer.render(next, resolveUpright);
      const status = draft?.result ?? markedStatus;
      const currentMasks = maskPreview(
        maskDraft?.settings ?? state.values.masks,
        maskDraft?.creation,
      );
      const snapshot = {
        ...rendered,
        ...(status ? { removal: status } : {}),
        ...(currentMasks ? { masks: currentMasks } : {}),
      };
      check();
      if (!isAgentPhotoSnapshot(snapshot) || (resolveUpright && !snapshot.geometry))
        throw new Error("调色预览无效");
      if (resolveUpright)
        next =
          applyPhotoParameterEdit(base, undefined, {
            type: "agent",
            changes: { ...edits, geometry: snapshot.geometry },
          })?.photo ?? base;
      lastRemoval = removal && draft ? { operation: removal, draft } : undefined;
      lastMasks =
        maskOperations && maskDraft ? { changes: maskOperations, draft: maskDraft } : undefined;
      options.onPreview?.({ photoId: base.id, requestId, baseValues, photo: next });
      return snapshot;
    },
    commit(reply: AgentReply) {
      check();
      const { removal, maskOperations, ...changes } = prepareAgentParameterChanges(reply, base);
      if (!sameRemoval(removal, lastRemoval?.operation)) throw new Error("移去结果与预览不匹配");
      if (JSON.stringify(maskOperations) !== JSON.stringify(lastMasks?.changes))
        throw new Error("蒙版操作与预览不匹配");
      const settings = lastMasks?.draft.settings;
      const edits = {
        ...changes,
        ...lastRemoval?.draft.changes,
        ...(settings ? { masks: settings } : {}),
      };
      if (Object.values(edits).some(Boolean)) options.onCommit(edits, baseValues);
      if (removal?.marked) options.onRemovalApplied?.();
    },
    dispose() {
      maskEditor.dispose();
      renderer.dispose();
      options.onPreview?.({ photoId: base.id, requestId, baseValues });
    },
  };
}
