import { Download, LoaderCircle, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";

export type EditorToolbarProps = {
  canUndo: boolean;
  canRedo: boolean;
  canReset: boolean;
  canExport: boolean;
  exporting?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onExport: () => void;
};

export function EditorToolbar({
  canUndo,
  canRedo,
  canReset,
  canExport,
  exporting = false,
  onUndo,
  onRedo,
  onReset,
  onExport,
}: EditorToolbarProps) {
  const actions = [
    { label: "撤销编辑", Icon: Undo2, enabled: canUndo, onClick: onUndo },
    { label: "重做编辑", Icon: Redo2, enabled: canRedo, onClick: onRedo },
    { label: "重置编辑", Icon: RotateCcw, enabled: canReset, onClick: onReset },
    {
      label: exporting ? "正在导出图片" : "导出图片",
      Icon: exporting ? LoaderCircle : Download,
      enabled: canExport && !exporting,
      onClick: onExport,
    },
  ];

  return (
    <div
      role="group"
      aria-label="编辑操作"
      aria-orientation="horizontal"
      className="flex h-9 shrink-0 items-center gap-2"
    >
      {actions.map(({ label, Icon, enabled, onClick }, index) => (
        <div key={label} className="flex shrink-0 items-center gap-2">
          {index === actions.length - 1 && (
            <span aria-hidden="true" className="toolbar-divider mx-1" />
          )}
          <IconTooltip label={label} side="top">
            <Button
              type="button"
              variant="toolbar"
              size="icon"
              aria-label={label}
              disabled={!enabled}
              onClick={onClick}
              className="size-9"
            >
              <Icon
                aria-hidden="true"
                className={
                  Icon === LoaderCircle
                    ? "size-4.5 animate-spin motion-reduce:animate-none"
                    : "size-4.5"
                }
                strokeWidth={2}
              />
            </Button>
          </IconTooltip>
        </div>
      ))}
    </div>
  );
}
