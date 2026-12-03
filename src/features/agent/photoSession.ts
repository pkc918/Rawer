import {
  isAgentPhotoSnapshot,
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
      const snapshot = markedStatus ? { ...rendered, removal: markedStatus } : rendered;
      check();
      if (!isAgentPhotoSnapshot(snapshot)) throw new Error("当前照片预览无效");
      return snapshot;
    },
    async preview({
      resolveUpright,
      removal,
      ...changes
    }: AgentPreviewChanges): Promise<AgentPhotoSnapshot> {
      check();
      const draft = removal
        ? lastRemoval && sameRemoval(lastRemoval.operation, removal)
          ? lastRemoval.draft
          : await prepareRemoval(removal, state.values, marks, readPixels)
        : undefined;
      const edits = { ...changes, ...draft?.changes };
      let next =
        applyPhotoParameterEdit(base, undefined, { type: "agent", changes: edits })?.photo ?? base;
      const rendered = await renderer.render(next, resolveUpright);
      const status = draft?.result ?? markedStatus;
      const snapshot = status ? { ...rendered, removal: status } : rendered;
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
      options.onPreview?.({ photoId: base.id, requestId, baseValues, photo: next });
      return snapshot;
    },
    commit(reply: AgentReply) {
      check();
      const { removal, ...changes } = prepareAgentParameterChanges(reply, base);
      if (!sameRemoval(removal, lastRemoval?.operation)) throw new Error("移去结果与预览不匹配");
      const edits = { ...changes, ...lastRemoval?.draft.changes };
      if (Object.values(edits).some(Boolean)) options.onCommit(edits, baseValues);
      if (removal?.marked) options.onRemovalApplied?.();
    },
    dispose() {
      renderer.dispose();
      options.onPreview?.({ photoId: base.id, requestId, baseValues });
    },
  };
}
