import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { PhotoAdjustments, ProjectPhoto } from "@/features/projects/types";
import {
  createPhotoEditorState,
  editorParametersToAdjustments,
  updatePhotoEditorState,
  type PhotoEditorState,
} from "./editor-parameters";

/** Pointer edits stay local. Release creates exactly one parent/history change. */
export function useSliderEdit(
  photo: ProjectPhoto | undefined,
  commitAdjustments: (id: string, values: PhotoAdjustments) => void,
  commitParameters?: (id: string, state: PhotoEditorState) => void,
) {
  const [draft, setDraft] = useState<ProjectPhoto>();
  const [interactive, setInteractive] = useState(false);
  const latest = useRef({ photo, commitAdjustments, commitParameters });
  latest.current = { photo, commitAdjustments, commitParameters };
  const gesture = useRef<{
    pointerId: number;
    photo: ProjectPhoto;
    draft?: ProjectPhoto;
    parameters?: PhotoEditorState;
  }>(undefined);
  const blocked = useRef(false);
  const finish = (commit: boolean) => {
    const edit = gesture.current;
    if (edit && !commit) blocked.current = true;
    gesture.current = undefined;
    if (commit && edit?.draft) {
      if (edit.parameters && latest.current.commitParameters)
        latest.current.commitParameters(edit.photo.id, edit.parameters);
      else latest.current.commitAdjustments(edit.photo.id, edit.draft.adjustments!);
    }
    setDraft(undefined);
    setInteractive(false);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useLayoutEffect(() => {
    finishRef.current(false);
    return () => {
      gesture.current = undefined;
    };
  }, [photo?.id, photo?.assetId]);
  useEffect(() => {
    const release = (event: globalThis.PointerEvent) => {
      const edit = gesture.current;
      if (!edit) {
        queueMicrotask(() => {
          blocked.current = false;
        });
        return;
      }
      if (edit?.pointerId !== event.pointerId) return;
      // Radix delivers its final value/commit during the same pointerup dispatch.
      queueMicrotask(() => {
        if (gesture.current === edit) finishRef.current(true);
      });
    };
    const cancel = () => finishRef.current(false);
    const cancelPointer = (event: globalThis.PointerEvent) => {
      if (gesture.current?.pointerId === event.pointerId) cancel();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && gesture.current) cancel();
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", cancelPointer);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancelPointer);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", escape, true);
    };
  }, []);
  function parameters(id: string, state: PhotoEditorState) {
    if (blocked.current) return;
    const edit = gesture.current;
    if (edit?.photo.id === id) {
      edit.parameters = state;
      edit.draft = {
        ...edit.photo,
        editorState: state,
        adjustments: editorParametersToAdjustments(state.values, state.geometry),
      };
      setDraft(edit.draft);
    } else if (commitParameters) commitParameters(id, state);
    else commitAdjustments(id, editorParametersToAdjustments(state.values, state.geometry));
  }
  return {
    photo: draft && draft.id === photo?.id && draft.assetId === photo.assetId ? draft : photo,
    interactive,
    parameters,
    adjustments(id: string, values: PhotoAdjustments) {
      if (blocked.current) return;
      const edit = gesture.current;
      if (edit?.photo.id === id) {
        parameters(
          id,
          updatePhotoEditorState(createPhotoEditorState(edit.draft ?? edit.photo), values),
        );
      } else commitAdjustments(id, values);
    },
    begin(event: PointerEvent<HTMLElement>) {
      if (
        event.button !== 0 ||
        gesture.current ||
        !photo ||
        !(event.target instanceof Element) ||
        !event.target.closest('[data-slot="slider"]')
      )
        return;
      if (event.target.closest('[data-slot="slider"]')?.hasAttribute("data-disabled")) return;
      blocked.current = false;
      gesture.current = { pointerId: event.pointerId, photo };
      setInteractive(true);
    },
  };
}
