import {
  isAgentPhotoSnapshot,
  type AgentParameterChanges,
  type AgentPhotoParameters,
  type AgentPhotoSnapshot,
  type AgentReply,
} from "@rawer/shared";
import type { ProjectPhoto } from "@/features/projects/types";
import {
  applyPhotoParameterEdit,
  createPhotoEditorState,
  editorParametersToAdjustments,
} from "@/features/editor/editor-parameters";
import { prepareAgentParameterChanges } from "./parameters";
import { AgentPreviewRenderer } from "./previewRenderer";

export type AgentPhotoPreview = {
  photoId: string;
  requestId: string;
  baseValues: AgentPhotoParameters;
  photo?: ProjectPhoto;
};
export type AgentPhotoOptions = {
  photo: ProjectPhoto;
  getPhoto: (id: string) => ProjectPhoto | undefined;
  onPreview?: (event: AgentPhotoPreview) => void;
  onCommit: (changes: AgentParameterChanges, baseValues: AgentPhotoParameters) => void;
};
export function matchesPhotoValues(photo: ProjectPhoto, values: AgentPhotoParameters): boolean {
  return JSON.stringify(createPhotoEditorState(photo).values) === JSON.stringify(values);
}
export function createAgentPhotoSession(
  requestId: string,
  options: AgentPhotoOptions,
  renderer: Pick<AgentPreviewRenderer, "render" | "dispose"> = new AgentPreviewRenderer(),
) {
  const state = structuredClone(createPhotoEditorState(options.photo));
  const base = {
    ...options.photo,
    editorState: state,
    adjustments: editorParametersToAdjustments(state.values),
  };
  const check = () => {
    const current = options.getPhoto(base.id);
    if (!current || current.assetId !== base.assetId || !matchesPhotoValues(current, state.values))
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
    async preview(changes: AgentParameterChanges): Promise<AgentPhotoSnapshot> {
      check();
      const next =
        applyPhotoParameterEdit(base, undefined, { type: "agent", changes })?.photo ?? base;
      const snapshot = await renderer.render(next);
      check();
      if (!isAgentPhotoSnapshot(snapshot)) throw new Error("调色预览无效");
      options.onPreview?.({ photoId: base.id, requestId, baseValues: state.values, photo: next });
      return snapshot;
    },
    commit(reply: AgentReply) {
      check();
      const changes = prepareAgentParameterChanges(reply, base);
      if (Object.values(changes).some(Boolean)) options.onCommit(changes, state.values);
    },
    dispose() {
      renderer.dispose();
      options.onPreview?.({ photoId: base.id, requestId, baseValues: state.values });
    },
  };
}
