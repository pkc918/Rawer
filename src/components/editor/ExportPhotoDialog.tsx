import { useEffect, useId, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Image as ImageIcon, Minus, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import type { ProjectPhoto } from "@/features/projects/types";
import { uiMessage } from "@/i18n/uiText";

const exportPanel = "min-w-0 rounded-xl border border-border/70 bg-card p-3";
const panelTitle = "mb-2.5 text-xs font-medium";
const compactField = "h-8 min-w-0 rounded-lg px-2.5 text-xs md:text-xs";

function DimensionsPanel({ title, scalable }: { title: string; scalable?: boolean }) {
  const { t } = useTranslation();
  return (
    <fieldset disabled aria-label={title} className={exportPanel}>
      <h3 className={panelTitle}>{title}</h3>
      <div className="grid grid-cols-2 gap-2.5 text-xs text-muted-foreground">
        <label className="grid gap-1.5">
          {t("photoExport.width")}
          <Input placeholder="—" className={compactField} />
        </label>
        <label className="grid gap-1.5">
          {t("photoExport.height")}
          <Input placeholder="—" className={compactField} />
        </label>
        {scalable && (
          <label className="col-span-2 grid gap-1.5">
            {t("photoExport.scale")}
            <Input placeholder="100%" className={compactField} />
          </label>
        )}
      </div>
    </fieldset>
  );
}

export function ExportPhotoDialog({
  photo,
  exporting,
  onClose,
  onExport,
}: {
  photo: Pick<ProjectPhoto, "name" | "previewUrl" | "thumbnailUrl" | "metadata">;
  exporting: boolean;
  onClose: () => void;
  onExport: (options: PhotoExportOptions) => Promise<void>;
}) {
  const { t } = useTranslation();
  const nameId = useId();
  const formatId = useId();
  const directoryId = useId();
  const desktop = isTauri();
  const preview = photo.previewUrl || photo.thumbnailUrl;
  const thumbnail = photo.thumbnailUrl || photo.previewUrl;
  const { width, height } = photo.metadata ?? {};
  const [name, setName] = useState(() => defaultExportName(photo.name));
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
      <DialogContent
        className="grid h-[min(720px,calc(100dvh-2rem))] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-2xl border-border/70 p-0 sm:max-w-[1120px]"
        overlayClassName="bg-black/30 dark:bg-black/50"
        showCloseButton={!busy}
      >
        <DialogHeader className="border-b border-border/70 px-5 py-4 pr-12 text-left">
          <DialogTitle className="text-base">{t("photoExport.title")}</DialogTitle>
          <DialogDescription className="sr-only">{photo.name}</DialogDescription>
        </DialogHeader>
        <form
          className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid min-h-0 gap-3 overflow-y-auto bg-muted/20 p-3 md:grid-cols-[8.5rem_minmax(0,1fr)_15.5rem] md:overflow-hidden lg:grid-cols-[10.5rem_minmax(0,1fr)_18rem]">
            <aside className="min-w-0 space-y-3 md:overflow-y-auto">
              <fieldset disabled className={exportPanel} aria-label={t("photoExport.scale")}>
                <div className="mb-2 flex items-center justify-between gap-1">
                  <h3 className="text-xs font-medium">{t("photoExport.scale")}</h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled
                    aria-label={t("photoExport.addScale")}
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-1.5">
                  <Input
                    aria-label={t("photoExport.scale")}
                    placeholder="1×"
                    className={compactField}
                  />
                  <Input
                    aria-label={t("photoExport.suffix")}
                    placeholder={t("photoExport.suffix")}
                    className={compactField}
                  />
                </div>
              </fieldset>
              <section className={exportPanel}>
                <h3 className={panelTitle}>{t("photoExport.item")}</h3>
                <div className="flex min-w-0 items-center gap-2 rounded-lg border border-border/70 bg-muted/50 p-1.5">
                  <div className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
                    {thumbnail ? (
                      <img src={thumbnail} alt="" className="size-full object-cover" />
                    ) : (
                      <ImageIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium" title={photo.name}>
                      {photo.name}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {format.toUpperCase()}
                      {width && height ? ` · ${width} × ${height}` : ""}
                    </p>
                  </div>
                </div>
              </section>
            </aside>

            <section className="grid min-h-64 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-xl border border-border/70 bg-card md:min-h-0">
              <div className="flex items-center gap-2 border-b border-border/70 px-3 py-2">
                <h3 className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium">
                  {t("photoExport.preview")}
                </h3>
                <Button type="button" variant="ghost" size="xs" disabled>
                  {t("photoExport.compare")}
                </Button>
              </div>
              <div className="grid min-h-0 place-items-center overflow-hidden bg-muted/60 p-3 dark:bg-black/25 md:p-5">
                {preview ? (
                  <img
                    src={preview}
                    alt={photo.name}
                    draggable={false}
                    className="size-full min-h-0 min-w-0 object-contain"
                  />
                ) : (
                  <ImageIcon
                    aria-hidden="true"
                    strokeWidth={1.4}
                    className="size-9 text-muted-foreground/65"
                  />
                )}
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-border/70 px-3 py-2">
                {preview ? (
                  <p className="truncate text-[10px] text-muted-foreground">
                    {t("photoExport.sourcePreview")}
                  </p>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled
                    aria-label={t("photoExport.zoomOut")}
                  >
                    <Minus aria-hidden="true" />
                  </Button>
                  <span className="text-[10px] text-muted-foreground">
                    {t("photoExport.fitPreview")}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled
                    aria-label={t("photoExport.zoomIn")}
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </section>

            <div className="min-w-0 space-y-3 md:overflow-y-auto">
              <section className={exportPanel}>
                <h3 className={panelTitle}>{t("photoExport.fileSettings")}</h3>
                <div className="grid gap-3">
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
              </section>
              <DimensionsPanel title={t("photoExport.imageSize")} scalable />
              <DimensionsPanel title={t("photoExport.canvasSize")} />
              <section className={exportPanel}>
                <h3 className={panelTitle}>{t("photoExport.metadata")}</h3>
                <p className="text-xs text-muted-foreground">{t("photoExport.copyright")}</p>
              </section>
              <section className={exportPanel}>
                <h3 className={panelTitle}>{t("photoExport.colorSpace")}</h3>
                <div className="grid gap-2 text-xs text-muted-foreground">
                  <label className="flex items-center gap-2">
                    <Checkbox disabled /> {t("photoExport.convertToSrgb")}
                  </label>
                  <label className="flex items-center gap-2">
                    <Checkbox disabled /> {t("photoExport.embedColorProfile")}
                  </label>
                </div>
              </section>
            </div>
          </div>

          <div className="grid gap-2 border-t border-border/70 bg-background px-4 py-3">
            {(!fileName || error || missingDirectory) && (
              <p role="alert" className="text-xs text-destructive">
                {!fileName
                  ? t("photoExport.invalidFileName")
                  : error
                    ? uiMessage(error)
                    : t("photoExport.directoryLoadError")}
              </p>
            )}
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="grid min-w-0 flex-1 gap-1 sm:max-w-lg">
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
              <DialogFooter className="flex-row justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  disabled={busy}
                  onClick={onClose}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="min-w-20 rounded-lg"
                  disabled={!canExport}
                >
                  {t(exporting ? "photoExport.exporting" : "photoExport.confirm")}
                </Button>
              </DialogFooter>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
