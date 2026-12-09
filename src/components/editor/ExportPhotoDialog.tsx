import { useEffect, useId, useMemo, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Image as ImageIcon, Plus } from "lucide-react";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { chooseExportDirectory, getExportDirectory } from "@/features/editor/export-photo";
import { exportPreviewUrl, type ExportPreviewSource } from "@/features/editor/export-preview";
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
import { setWindowControlsHidden } from "@/lib/native-window";
import { cn } from "@/lib/utils";

const exportPanel = "min-w-0 rounded-xl bg-background/50 p-3 dark:bg-white/[0.04]";
const panelTitle = "mb-2.5 text-xs font-semibold";
const compactField = "h-8 min-w-0 rounded-lg px-2.5 text-xs md:text-xs";
type PreviewMode = "preview" | "compare";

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
  exportPreview,
  exporting,
  onClose,
  onExport,
}: {
  photo: Pick<ProjectPhoto, "name" | "previewUrl" | "thumbnailUrl" | "metadata" | "adjustments">;
  exportPreview?: ExportPreviewSource;
  exporting: boolean;
  onClose: () => void;
  onExport: (options: PhotoExportOptions) => Promise<void>;
}) {
  const { t } = useTranslation();
  const nameId = useId();
  const formatId = useId();
  const directoryId = useId();
  const desktop = isTauri();
  const sourcePreview = photo.previewUrl || photo.thumbnailUrl;
  const preview = useMemo(
    () => exportPreviewUrl(exportPreview, photo.adjustments) ?? sourcePreview,
    [exportPreview, photo.adjustments, sourcePreview],
  );
  const { width, height } = photo.metadata ?? {};
  const [name, setName] = useState(() => defaultExportName(photo.name));
  const [format, setFormat] = useState<PhotoExportFormat>("png");
  const [directory, setDirectory] = useState<string>();
  const [loadingDirectory, setLoadingDirectory] = useState(desktop);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState("");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("preview");
  const fileName = exportFileName(name);
  const busy = exporting || choosing;
  const canExport = Boolean(fileName && (!desktop || directory) && !busy);
  const missingDirectory = desktop && !loadingDirectory && !directory;

  useEffect(() => {
    void setWindowControlsHidden(true).catch(() => undefined);
    return () => {
      void setWindowControlsHidden(false).catch(() => undefined);
    };
  }, []);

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
        className="grid h-[80dvh] w-[80vw] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-2xl border-border/70 p-0 sm:max-w-[80vw]"
        overlayClassName="bg-black/30 dark:bg-black/50"
        showCloseButton={false}
      >
        <DialogHeader className="flex flex-row items-center justify-between gap-4 border-b border-border/70 px-5 py-2 text-left">
          <div className="min-w-0">
            <DialogTitle className="truncate text-base">{t("photoExport.title")}</DialogTitle>
            <DialogDescription className="sr-only">{photo.name}</DialogDescription>
          </div>
          <Tabs
            value={previewMode}
            onValueChange={(value) => setPreviewMode(value as PreviewMode)}
            className="shrink-0"
          >
            <TabsList
              aria-label={t("photoExport.preview")}
              className="rounded-full bg-foreground/5 group-data-[orientation=horizontal]/tabs:h-8"
            >
              <TabsTrigger value="preview" className="rounded-full px-3 text-xs">
                {t("photoExport.preview")}
              </TabsTrigger>
              <TabsTrigger value="compare" className="rounded-full px-3 text-xs">
                {t("photoExport.compare")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </DialogHeader>
        <form
          className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid min-h-0 gap-1 overflow-y-auto bg-editor-canvas p-1 md:grid-cols-[minmax(0,1fr)_20rem] md:overflow-hidden lg:grid-cols-[minmax(0,1fr)_22rem]">
            <section className="flex min-h-[22rem] min-w-0 flex-col gap-1 md:min-h-0">
              <div className="flex min-h-0 flex-1 flex-col p-2 md:p-3">
                <div className="grid min-h-0 flex-1 place-items-center overflow-hidden">
                  {preview ? (
                    previewMode === "compare" ? (
                      <div className="grid size-full min-h-0 grid-cols-2 gap-2 md:gap-4">
                        <figure className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-1">
                          <div className="grid min-h-0 place-items-center overflow-hidden">
                            <img
                              src={sourcePreview}
                              alt={photo.name}
                              draggable={false}
                              className="size-full min-h-0 min-w-0 object-contain"
                            />
                          </div>
                          <figcaption className="text-center text-[10px] text-muted-foreground">
                            {t("photoExport.sourcePreview")}
                          </figcaption>
                        </figure>
                        <figure className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-1">
                          <div className="grid min-h-0 place-items-center overflow-hidden">
                            <img
                              src={preview}
                              alt={photo.name}
                              draggable={false}
                              className="size-full min-h-0 min-w-0 object-contain"
                            />
                          </div>
                          <figcaption className="text-center text-[10px] text-muted-foreground">
                            {t("photoExport.preview")}
                          </figcaption>
                        </figure>
                      </div>
                    ) : (
                      <img
                        src={preview}
                        alt={photo.name}
                        draggable={false}
                        className="size-full min-h-0 min-w-0 object-contain"
                      />
                    )
                  ) : (
                    <ImageIcon
                      aria-hidden="true"
                      strokeWidth={1.4}
                      className="size-9 text-muted-foreground/65"
                    />
                  )}
                </div>
              </div>

              <div className="island flex h-30 min-w-0 shrink-0 flex-col overflow-hidden rounded-2xl">
                <div className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden p-1.5 pb-2">
                  <div
                    role="list"
                    aria-label={t("photoExport.item")}
                    className="flex h-full w-max min-w-full items-center gap-2"
                  >
                    <div
                      role="listitem"
                      aria-current="true"
                      aria-label={photo.name}
                      title={photo.name}
                      className="relative flex h-15 w-auto shrink-0 items-center justify-center"
                    >
                      {preview ? (
                        <img
                          src={preview}
                          alt=""
                          draggable={false}
                          className="h-full w-auto rounded-lg bg-muted/40 object-contain ring-2 ring-foreground/70 ring-offset-2 ring-offset-background"
                        />
                      ) : (
                        <div className="flex h-full w-20 items-center justify-center rounded-lg bg-muted/40 ring-2 ring-foreground/70 ring-offset-2 ring-offset-background">
                          <ImageIcon aria-hidden="true" className="size-5 text-muted-foreground" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div
                  role="toolbar"
                  aria-label={t("photoExport.scale")}
                  className="flex h-12 shrink-0 items-center justify-between gap-3 border-t border-foreground/10 px-3"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <h3 className="shrink-0 text-xs font-medium">{t("photoExport.item")}</h3>
                    <p className="min-w-0 truncate text-[10px] text-muted-foreground">
                      {photo.name} · {format.toUpperCase()}
                      {width && height ? ` · ${width} × ${height}` : ""}
                    </p>
                  </div>
                  <fieldset
                    disabled
                    className="flex shrink-0 items-center gap-2"
                    aria-label={t("photoExport.scale")}
                  >
                    <span className="text-xs font-medium">{t("photoExport.scale")}</span>
                    <div className="flex items-center gap-1.5">
                      <Input
                        aria-label={t("photoExport.scale")}
                        placeholder="1×"
                        className={cn(compactField, "h-7 w-14 text-center")}
                      />
                      <Input
                        aria-label={t("photoExport.suffix")}
                        placeholder={t("photoExport.suffix")}
                        className={cn(compactField, "h-7 w-24")}
                      />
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
                  </fieldset>
                </div>
              </div>
            </section>

            <aside className="island min-h-0 min-w-0 space-y-2.5 overflow-y-auto overscroll-contain p-2.5 [scrollbar-gutter:stable]">
              {(!fileName || error || missingDirectory) && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {!fileName
                    ? t("photoExport.invalidFileName")
                    : error
                      ? uiMessage(error)
                      : t("photoExport.directoryLoadError")}
                </p>
              )}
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
            </aside>
          </div>

          <DialogFooter className="flex-row justify-end border-t border-border/70 bg-background px-4 py-3">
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
            <Button type="submit" size="sm" className="min-w-20 rounded-lg" disabled={!canExport}>
              {t(exporting ? "photoExport.exporting" : "photoExport.confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
