import type { AgentRemovalChanges, AgentRemovalPreview } from "@rawer/shared";
import type { EditorParameters } from "@/features/editor/editor-parameters";
import { newDustStrokes } from "@/features/editor/retouch-dust";
import {
  maxRetouchStrokes,
  type RetouchSettings,
  type RetouchStroke,
} from "@/features/editor/retouch";

type RemovalEdits = Pick<EditorParameters, "retouch" | "blemishes">;

function appendStrokes(settings: RetouchSettings, additions: readonly RetouchStroke[]) {
  if (!settings.enabled && settings.strokes.length)
    throw new Error("请先启用已有的移去或去除瑕疵效果，再重新发送");
  if (settings.strokes.length + additions.length > maxRetouchStrokes)
    throw new Error("已达到移去笔刷数量上限");
  return { enabled: true, strokes: [...settings.strokes, ...additions] };
}

export async function prepareRemoval(
  operation: AgentRemovalChanges,
  values: RemovalEdits,
  marks: readonly RetouchStroke[],
  readPixels: () => Promise<ImageData>,
) {
  const changes: Partial<RemovalEdits> = {};
  const result: AgentRemovalPreview = { markedCount: marks.length };
  if (operation.marked) {
    if (!marks.length) throw new Error("当前没有圈选区域，请先标记要移去的区域");
    changes.retouch = appendStrokes(values.retouch, marks);
    result.markedCount = 0;
    result.removedMarks = marks.length;
  }
  if (operation.dust) {
    const additions = newDustStrokes(await readPixels(), values.blemishes);
    if (additions.length) changes.blemishes = appendStrokes(values.blemishes, additions);
    result.removedDust = additions.length;
  }
  return { changes, result };
}
