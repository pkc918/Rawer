import { useState } from "react";
import type { ProjectPhoto } from "@/features/projects/types";
import { emptyRetouch, type RetouchSettings } from "./retouch";
import { useRetouch } from "./use-retouch";

export function useAgentRemovalMarks(photo: ProjectPhoto | undefined, available: boolean) {
  const key = photo && JSON.stringify([photo.id, photo.assetId]);
  const [marking, setMarking] = useState<string>();
  const [drafts, setDrafts] = useState<Record<string, RetouchSettings>>({});
  const settings = (key && drafts[key]) || emptyRetouch;
  const active = Boolean(available && key && marking === key);
  const { brush, overlay, panel } = useRetouch({
    photoId: key,
    active,
    settings,
    onChange: (_, next) => {
      if (key) setDrafts((current) => ({ ...current, [key]: next }));
    },
  });

  function clear(applied = false) {
    if (!key) return;
    setDrafts((current) => {
      const latest = current[key];
      if (!latest) return current;
      if (applied && !settings.strokes.every((stroke, index) => latest.strokes[index] === stroke))
        return current;
      const strokes = applied ? latest.strokes.slice(settings.strokes.length) : [];
      if (strokes.length) return { ...current, [key]: { ...latest, strokes } };
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  return {
    brush,
    overlay,
    controls: {
      available,
      active,
      strokes: settings.strokes,
      size: panel.workspace.size,
      onToggle: () => setMarking((current) => (current === key ? undefined : key)),
      onSizeChange: (size: number) => panel.onWorkspaceChange({ size }),
      onClear: () => clear(),
      onApplied: () => clear(true),
    },
  };
}

export type AgentRemovalMarkControls = ReturnType<typeof useAgentRemovalMarks>["controls"];
