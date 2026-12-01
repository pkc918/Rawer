import {
  isAgentPhotoSnapshot,
  type AgentParameterChanges,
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
  type PhotoEditSnapshot,
} from "@/features/editor/editor-parameters";
import { prepareAgentParameterChanges } from "./parameters";
import { AgentPreviewRenderer } from "./previewRenderer";

export type AgentPhotoPreview = {
  photoId: string;
  requestId: string;
  baseValues: PhotoEditSnapshot;
  photo?: ProjectPhoto;
};
export type AgentPhotoOptions = {
  photo: ProjectPhoto;
  getPhoto: (id: string) => ProjectPhoto | undefined;
  onPreview?: (event: AgentPhotoPreview) => void;
  onCommit: (changes: AgentParameterChanges, baseValues: PhotoEditSnapshot) => void;
};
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
  return {
    async initial() {
      check();
      const snapshot = await renderer.render(base);
      check();
      if (!isAgentPhotoSnapshot(snapshot)) throw new Error("当前照片预览无效");
      return snapshot;
    },
    async preview({
      resolveUpright,
      ...changes
    }: AgentPreviewChanges): Promise<AgentPhotoSnapshot> {
      check();
      let next =
        applyPhotoParameterEdit(base, undefined, { type: "agent", changes })?.photo ?? base;
      const snapshot = await renderer.render(next, resolveUpright);
      check();
      if (!isAgentPhotoSnapshot(snapshot) || (resolveUpright && !snapshot.geometry))
        throw new Error("调色预览无效");
      if (resolveUpright)
        next =
          applyPhotoParameterEdit(base, undefined, {
            type: "agent",
            changes: { ...changes, geometry: snapshot.geometry },
          })?.photo ?? base;
      options.onPreview?.({ photoId: base.id, requestId, baseValues, photo: next });
      return snapshot;
    },
    commit(reply: AgentReply) {
      check();
      const changes = prepareAgentParameterChanges(reply, base);
      if (Object.values(changes).some(Boolean)) options.onCommit(changes, baseValues);
    },
    dispose() {
      renderer.dispose();
      options.onPreview?.({ photoId: base.id, requestId, baseValues });
    },
  };
}
