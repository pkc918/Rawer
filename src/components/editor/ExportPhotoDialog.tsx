import { useEffect, useId, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { chooseExportDirectory, getExportDirectory } from "@/features/editor/export-photo";
import {
  defaultExportName,
  exportExtensions,
  exportFileName,
  photoExportFormats,
  type PhotoExportFormat,
  type PhotoExportOptions,
} from "@/features/editor/export-options";
import { uiMessage } from "@/i18n/uiText";

export function ExportPhotoDialog({
  sourceName,
  exporting,
  onClose,
  onExport,
}: {
  sourceName: string;
  exporting: boolean;
  onClose: () => void;
  onExport: (options: PhotoExportOptions) => Promise<void>;
}) {
  const { t } = useTranslation();
  const nameId = useId();
  const formatId = useId();
  const directoryId = useId();
  const desktop = isTauri();
  const [name, setName] = useState(() => defaultExportName(sourceName));
  const [format, setFormat] = useState<PhotoExportFormat>("png");
  const [directory, setDirectory] = useState<string>();
  const [loadingDirectory, setLoadingDirectory] = useState(desktop);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState("");
  const fileName = exportFileName(name);
  const busy = exporting || choosing;
  const canExport = Boolean(fileName && (!desktop || directory) && !busy);
  const missingDirectory = desktop && !loadingDirectory && !directory;

  useEffect(() => {
    if (!desktop) return;
    let current = true;
    void getExportDirectory()
      .then(
        (value) => {
          if (current) setDirectory(value);
        },
        () => undefined,
      )
      .finally(() => {
        if (current) setLoadingDirectory(false);
      });
    return () => {
      current = false;
    };
  }, [desktop]);

  async function chooseDirectory() {
    setChoosing(true);
    setError("");
    try {
      const chosen = await chooseExportDirectory(directory);
      if (chosen) setDirectory(chosen);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setChoosing(false);
    }
  }

  async function submit() {
    if (!canExport || !fileName) return;
    setError("");
    try {
      await onExport({ fileName, format, directory });
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="rounded-2xl sm:max-w-md" showCloseButton={!busy}>
        <DialogHeader className="pr-6">
          <DialogTitle>{t("photoExport.title")}</DialogTitle>
          <DialogDescription className="truncate" title={sourceName}>
            {sourceName}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <div className="grid gap-1.5">
              <label htmlFor={nameId} className="text-xs font-medium">
                {t("photoExport.fileName")}
              </label>
              <div className="relative">
                <Input
                  id={nameId}
                  value={name}
                  disabled={busy}
                  aria-invalid={!fileName}
                  spellCheck={false}
                  onChange={(event) => setName(event.target.value)}
                  onBlur={() => {
                    if (fileName) setName(fileName);
                  }}
                  className="h-8 rounded-lg pr-12 text-xs md:text-xs"
                />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                  {exportExtensions[format]}
                </span>
              </div>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor={formatId} className="text-xs font-medium">
                {t("photoExport.format")}
              </label>
              <Select
                value={format}
                disabled={busy}
                onValueChange={(value: PhotoExportFormat) => setFormat(value)}
              >
                <SelectTrigger id={formatId} size="sm" className="w-full rounded-lg text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {photoExportFormats.map((format) => (
                    <SelectItem key={format} value={format}>
                      {format.toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <p id={directoryId} className="text-xs font-medium">
              {t("photoExport.directory")}
            </p>
            <div className="flex min-w-0 items-center gap-2 rounded-lg border border-border/70 px-2.5 py-1">
              <p
                aria-labelledby={directoryId}
                className="min-w-0 flex-1 truncate py-1 text-xs text-muted-foreground"
                title={directory}
              >
                {desktop
                  ? (directory ??
                    t(
                      loadingDirectory
                        ? "photoExport.loadingDirectory"
                        : "photoExport.chooseDirectory",
                    ))
                  : t("photoExport.browserDirectory")}
              </p>
              {desktop && (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  aria-label={t("photoExport.chooseDirectory")}
                  aria-haspopup="dialog"
                  disabled={busy || loadingDirectory}
                  onClick={() => void chooseDirectory()}
                >
                  {t("common.change")}
                </Button>
              )}
            </div>
          </div>
          {(!fileName || error || missingDirectory) && (
            <p role="alert" className="text-xs text-destructive">
              {!fileName
                ? t("photoExport.invalidFileName")
                : error
                  ? uiMessage(error)
                  : t("photoExport.directoryLoadError")}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!canExport}>
              {t(exporting ? "photoExport.exporting" : "photoExport.confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
