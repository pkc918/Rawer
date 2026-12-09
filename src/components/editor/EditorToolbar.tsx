import { useUiText } from "@/i18n/uiText";
import { Fragment } from "react";
import { Redo2, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import type { ExportPreviewSource } from "@/features/editor/export-preview";

export type EditorToolbarProps = {
  canUndo: boolean;
  canRedo: boolean;
  canReset: boolean;
  canExport: boolean;
  exporting?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onExport: (preview?: ExportPreviewSource) => void;
};

export function EditorToolbar({
  canUndo,
  canRedo,
  canReset,
  onUndo,
  onRedo,
  onReset,
}: Pick<EditorToolbarProps, "canUndo" | "canRedo" | "canReset" | "onUndo" | "onRedo" | "onReset">) {
  const translateUi = useUiText();
  const actions = [
    { label: translateUi("撤销编辑"), Icon: Undo2, enabled: canUndo, onClick: onUndo },
    { label: translateUi("重做编辑"), Icon: Redo2, enabled: canRedo, onClick: onRedo },
    { label: translateUi("重置编辑"), Icon: RotateCcw, enabled: canReset, onClick: onReset },
  ];

  return (
    <div
      role="group"
      aria-label={translateUi("编辑操作")}
      aria-orientation="horizontal"
      className="flex h-9 shrink-0 items-center gap-1"
    >
      {actions.map(({ label, Icon, enabled, onClick }, index) => (
        <Fragment key={label}>
          {index === 2 && <span aria-hidden="true" className="toolbar-divider mx-1" />}
          <IconTooltip label={label} side="top">
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={label}
              disabled={!enabled}
              onClick={onClick}
              className="size-9 rounded-full"
            >
              <Icon aria-hidden="true" className="size-4.5" strokeWidth={2} />
            </Button>
          </IconTooltip>
        </Fragment>
      ))}
    </div>
  );
}
