import { useState } from "react";
import { createRoot } from "react-dom/client";
import { EditorPage } from "@/components/editor/EditorPage";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  applyPhotoParameterEdit,
  attachPhotoEditorState,
  type ParameterAction,
  type ParameterHistory,
} from "@/features/editor/editor-parameters";
import {
  createPhotoEditDocument,
  readPhotoEditDocument,
} from "@/features/editor/photo-edit-document";
import { cropCanvas } from "@/features/editor/crop";
import { exportPhoto } from "@/features/editor/export-photo";
import "@/App.css";
const source = document.createElement("canvas");
source.width = 900;
source.height = 600;
const c = source.getContext("2d")!;
for (let y = 0; y < 6; y++)
  for (let x = 0; x < 9; x++) {
    c.fillStyle = `hsl(${x * 25 + y * 10} 60% ${35 + y * 5}%)`;
    c.fillRect(x * 100, y * 100, 100, 100);
    c.fillStyle = "white";
    c.font = "24px sans-serif";
    c.fillText(`${x},${y}`, x * 100 + 30, y * 100 + 55);
  }
const initial = attachPhotoEditorState({
  id: "crop-regression",
  name: "crop-grid.png",
  previewUrl: source.toDataURL(),
  metadata: { width: 900, height: 600 },
});
function App() {
  const [photo, setPhoto] = useState(initial);
  const [history, setHistory] = useState<ParameterHistory>();
  const [pngCheck, setPngCheck] = useState("");
  const [edits, setEdits] = useState(0);
  function apply(action: ParameterAction) {
    const result = applyPhotoParameterEdit(photo, history, action);
    if (!result) return;
    setPhoto(result.photo);
    setHistory(result.history);
    setEdits((n) => n + 1);
  }
  const cropped = cropCanvas(source, photo.adjustments?.crop);
  return (
    <TooltipProvider>
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-4 bg-background px-4 py-2 text-xs">
          <output aria-label="裁剪验证状态">
            编辑次数 {edits} · 导出尺寸 {cropped.width} × {cropped.height} · 历史{" "}
            {history?.past.length ?? 0}
          </output>
          <output aria-label="PNG导出校验">{pngCheck}</output>
          <button
            onClick={async () => {
              const blob = await new Promise<Blob>((resolve) =>
                cropped.toBlob((blob) => resolve(blob!), "image/png"),
              );
              const bitmap = await createImageBitmap(blob);
              const output = document.createElement("canvas");
              output.width = bitmap.width;
              output.height = bitmap.height;
              const context = output.getContext("2d")!;
              context.drawImage(bitmap, 0, 0);
              const rgba = context.getImageData(0, 0, output.width, output.height).data;
              const opaque = rgba.every((v, i) => i % 4 !== 3 || v === 255);
              bitmap.close();
              setPngCheck(
                `PNG ${output.width} × ${output.height} · ${opaque ? "无透明边缘" : "存在透明边缘"}`,
              );
            }}
          >
            验证PNG像素
          </button>
          <button
            onClick={() => {
              const document = createPhotoEditDocument(photo);
              const editorState = readPhotoEditDocument(
                photo,
                JSON.parse(JSON.stringify(document)),
              );
              setPhoto(attachPhotoEditorState({ ...photo, editorState }));
            }}
          >
            重新打开配置
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <EditorPage
            photos={[photo]}
            activePhotoId={photo.id}
            onSelect={() => {}}
            onBack={() => {}}
            onAdjustmentsChange={(_, adjustments) => apply({ type: "adjust", adjustments })}
            onParametersChange={(_, state) => apply({ type: "parameters", state })}
            onAgentChanges={(_, changes, baseValues) =>
              apply({ type: "agent", changes, baseValues })
            }
            editorActions={{
              canUndo: Boolean(history?.past.length),
              canRedo: Boolean(history?.future.length),
              canReset: Boolean(history?.past.length),
              onUndo: () => apply({ type: "undo" }),
              onRedo: () => apply({ type: "redo" }),
              onReset: () => apply({ type: "reset" }),
              canExport: true,
              exporting: false,
              onExport: () => {
                void exportPhoto(photo);
              },
            }}
          />
        </div>
      </div>
    </TooltipProvider>
  );
}
const root = createRoot(document.querySelector("#root")!);
root.render(<App />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
