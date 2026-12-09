import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Image as ImageIcon, Link2 } from "lucide-react";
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
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { exportPreviewUrl, type ExportPreviewSource } from "@/features/editor/export-preview";
import {
  exportBaseSize,
  exportSizeFromHeight,
  exportSizeFromPercent,
  exportSizeFromWidth,
  exportSizePercent,
  isValidExportSize,
  type ExportImageSize,
} from "@/features/editor/export-size";
import {
  defaultExportName,
  exportMetadataFor,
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

const fieldGrid = "grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2";
const plainNumberInput =
  "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
type PreviewMode = "preview" | "compare";
type MetadataMode = "none" | "copyright";

function ExportSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 space-y-2 rounded-xl bg-background/50 p-2.5 dark:bg-white/[0.04]"
    >
      <h3 id={titleId} className="text-xs font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function ImageSizePanel({
  base,
  width,
  height,
  scale,
  disabled,
  invalid,
  onWidthChange,
  onHeightChange,
  onScaleChange,
}: {
  base?: ExportImageSize;
  width: string;
  height: string;
  scale: string;
  disabled: boolean;
  invalid: boolean;
  onWidthChange: (value: string) => void;
  onHeightChange: (value: string) => void;
  onScaleChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const unavailable = disabled || !base;
  return (
    <ExportSection title={t("photoExport.imageSize")}>
      <div className="space-y-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <InputGroup
            data-disabled={unavailable}
            className="h-8 rounded-lg bg-transparent dark:bg-transparent"
          >
            <InputGroupAddon align="inline-start" className="pl-2.5 text-xs">
              {t("photoExport.width")}
            </InputGroupAddon>
            <InputGroupInput
              id={`${id}-width`}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={width}
              disabled={unavailable}
              aria-invalid={invalid}
              placeholder="—"
              onChange={(event) => onWidthChange(event.target.value)}
              className={cn(plainNumberInput, "h-8 px-1 text-xs md:text-xs")}
            />
            <InputGroupAddon align="inline-end" className="pr-2.5 text-[10px]">
              px
            </InputGroupAddon>
          </InputGroup>
          <span
            role="img"
            aria-label={t("photoExport.lockedRatio")}
            title={t("photoExport.lockedRatio")}
            className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground/5 text-muted-foreground"
          >
            <Link2 aria-hidden="true" strokeWidth={1.8} className="size-3" />
          </span>
          <InputGroup
            data-disabled={unavailable}
            className="h-8 rounded-lg bg-transparent dark:bg-transparent"
          >
            <InputGroupAddon align="inline-start" className="pl-2.5 text-xs">
              {t("photoExport.height")}
            </InputGroupAddon>
            <InputGroupInput
              id={`${id}-height`}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={height}
              disabled={unavailable}
              aria-invalid={invalid}
              placeholder="—"
              onChange={(event) => onHeightChange(event.target.value)}
              className={cn(plainNumberInput, "h-8 px-1 text-xs md:text-xs")}
            />
            <InputGroupAddon align="inline-end" className="pr-2.5 text-[10px]">
              px
            </InputGroupAddon>
          </InputGroup>
        </div>
        <InputGroup
          data-disabled={unavailable}
          className="h-8 rounded-lg bg-transparent dark:bg-transparent"
        >
          <InputGroupAddon align="inline-start" className="pl-2.5 text-xs">
            {t("photoExport.scale")}
          </InputGroupAddon>
          <InputGroupInput
            id={`${id}-scale`}
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={scale}
            disabled={unavailable}
            aria-invalid={invalid}
            placeholder="100"
            onChange={(event) => onScaleChange(event.target.value)}
            className={cn(plainNumberInput, "h-8 px-1 text-xs md:text-xs")}
          />
          <InputGroupAddon align="inline-end" className="pr-3 text-xs">
            %
          </InputGroupAddon>
        </InputGroup>
      </div>
    </ExportSection>
  );
}

function MetadataPanel({
  mode,
  available,
  disabled,
  onChange,
}: {
  mode: MetadataMode;
  available: boolean;
  disabled: boolean;
  onChange: (mode: MetadataMode) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const options = [
    {
      value: "none" as const,
      label: t("photoExport.metadataNone"),
      description: t("photoExport.metadataNoneDescription"),
    },
    {
      value: "copyright" as const,
      label: t("photoExport.copyright"),
      description: t("photoExport.metadataCopyrightDescription"),
    },
  ];
  return (
    <ExportSection title={t("photoExport.metadata")}>
      <fieldset disabled={disabled}>
        <legend className="sr-only">{t("photoExport.metadata")}</legend>
        <div className="space-y-1">
          {options.map((option) => {
            const selected = mode === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 transition-colors",
                  selected ? "bg-foreground/[0.045]" : "hover:bg-foreground/[0.03]",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-metadata`}
                  value={option.value}
                  checked={selected}
                  onChange={() => onChange(option.value)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border transition-colors peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
                    selected ? "border-primary" : "border-muted-foreground/40",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full bg-primary transition-transform",
                      selected ? "scale-100" : "scale-0",
                    )}
                  />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-foreground">{option.label}</span>
                  <span className="mt-0.5 block text-[10px] leading-4 text-muted-foreground">
                    {option.description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {mode === "copyright" && !available && (
        <p className="mt-2 text-[10px] leading-4 text-muted-foreground">
          {t("photoExport.metadataUnavailable")}
        </p>
      )}
    </ExportSection>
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
  const sourcePreview = photo.previewUrl || photo.thumbnailUrl;
  const preview = useMemo(
    () => exportPreviewUrl(exportPreview, photo.adjustments) ?? sourcePreview,
    [exportPreview, photo.adjustments, sourcePreview],
  );
  const [name, setName] = useState(() => defaultExportName(photo.name));
  const [format, setFormat] = useState<PhotoExportFormat>("png");
  const [error, setError] = useState("");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("preview");
  const [imageWidth, setImageWidth] = useState("");
  const [imageHeight, setImageHeight] = useState("");
  const [imageScale, setImageScale] = useState("100");
  const [metadataMode, setMetadataMode] = useState<MetadataMode>("none");
  const [loadedBaseSize, setLoadedBaseSize] = useState<ExportImageSize>();
  const metadataBaseSize = useMemo(
    () => exportBaseSize(photo.metadata?.width, photo.metadata?.height, photo.adjustments),
    [photo.metadata?.width, photo.metadata?.height, photo.adjustments],
  );
  const baseSize = metadataBaseSize ?? loadedBaseSize;
  const parsedImageSize = useMemo<ExportImageSize | undefined>(() => {
    if (!imageWidth.trim() || !imageHeight.trim()) return;
    const nextWidth = Number(imageWidth);
    const nextHeight = Number(imageHeight);
    return Number.isFinite(nextWidth) && Number.isFinite(nextHeight)
      ? { width: nextWidth, height: nextHeight }
      : undefined;
  }, [imageHeight, imageWidth]);
  const imageSizeInvalid = Boolean(baseSize && !isValidExportSize(parsedImageSize));
  const exportImageSize = isValidExportSize(parsedImageSize) ? parsedImageSize : undefined;
  const summarySize = exportImageSize ?? baseSize;
  const exportMetadata = useMemo(() => exportMetadataFor(photo.metadata), [photo.metadata]);
  const fileName = exportFileName(name);
  const busy = exporting;
  const canExport = Boolean(fileName && !busy && !imageSizeInvalid);

  useEffect(() => {
    if (metadataBaseSize) {
      setLoadedBaseSize(undefined);
      return;
    }
    const source = photo.previewUrl ?? photo.thumbnailUrl;
    if (!source) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled)
        setLoadedBaseSize(
          exportBaseSize(image.naturalWidth, image.naturalHeight, photo.adjustments),
        );
    };
    image.src = source;
    return () => {
      cancelled = true;
    };
  }, [metadataBaseSize, photo.adjustments, photo.previewUrl, photo.thumbnailUrl]);

  useEffect(() => {
    if (!baseSize) return;
    setImageWidth(String(baseSize.width));
    setImageHeight(String(baseSize.height));
    setImageScale("100");
  }, [baseSize]);

  useEffect(() => {
    void setWindowControlsHidden(true).catch(() => undefined);
    return () => {
      void setWindowControlsHidden(false).catch(() => undefined);
    };
  }, []);

  async function submit() {
    if (!canExport || !fileName) return;
    setError("");
    try {
      await onExport({
        fileName,
        format,
        ...(exportImageSize ? { imageSize: exportImageSize } : {}),
        ...(metadataMode === "copyright" && exportMetadata ? { metadata: exportMetadata } : {}),
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  }

  function changeFormat(value: PhotoExportFormat) {
    setFormat(value);
    setName((current) => exportFileName(current) ?? current);
  }

  function changeImageWidth(value: string) {
    setImageWidth(value);
    const width = Number(value);
    if (!baseSize || !Number.isFinite(width) || width < 1) return;
    const size = exportSizeFromWidth(baseSize, width);
    setImageWidth(String(size.width));
    setImageHeight(String(size.height));
    setImageScale(String(exportSizePercent(baseSize, size)));
  }

  function changeImageHeight(value: string) {
    setImageHeight(value);
    const height = Number(value);
    if (!baseSize || !Number.isFinite(height) || height < 1) return;
    const size = exportSizeFromHeight(baseSize, height);
    setImageWidth(String(size.width));
    setImageHeight(String(size.height));
    setImageScale(String(exportSizePercent(baseSize, size)));
  }

  function changeImageScale(value: string) {
    setImageScale(value);
    const percent = Number(value);
    if (!baseSize || !Number.isFinite(percent) || percent <= 0) return;
    const size = exportSizeFromPercent(baseSize, percent);
    setImageWidth(String(size.width));
    setImageHeight(String(size.height));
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
                <div className="flex h-12 shrink-0 items-center border-t border-foreground/10 px-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <h3 className="shrink-0 text-xs font-medium">{t("photoExport.item")}</h3>
                    <p className="min-w-0 truncate text-[10px] text-muted-foreground">
                      {photo.name} · {format.toUpperCase()}
                      {summarySize ? ` · ${summarySize.width} × ${summarySize.height}` : ""}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <aside className="island min-h-0 min-w-0 space-y-2 overflow-y-auto overscroll-contain p-1.5 [scrollbar-gutter:stable]">
              {(!fileName || imageSizeInvalid || error) && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {!fileName
                    ? t("photoExport.invalidFileName")
                    : imageSizeInvalid
                      ? t("photoExport.invalidImageSize")
                      : uiMessage(error)}
                </p>
              )}
              <ExportSection title={t("photoExport.fileSettings")}>
                <div className={fieldGrid}>
                  <label htmlFor={nameId} className="text-xs font-medium">
                    {t("photoExport.fileName")}
                  </label>
                  <div className="relative min-w-0">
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
                      className="h-8 w-full rounded-lg pr-12 text-xs md:text-xs"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                      {exportExtensions[format]}
                    </span>
                  </div>
                  <label htmlFor={formatId} className="text-xs font-medium">
                    {t("photoExport.format")}
                  </label>
                  <Select value={format} disabled={busy} onValueChange={changeFormat}>
                    <SelectTrigger
                      id={formatId}
                      size="sm"
                      className="h-8 w-full rounded-lg text-xs"
                    >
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
              </ExportSection>
              <ImageSizePanel
                base={baseSize}
                width={imageWidth}
                height={imageHeight}
                scale={imageScale}
                disabled={busy}
                invalid={imageSizeInvalid}
                onWidthChange={changeImageWidth}
                onHeightChange={changeImageHeight}
                onScaleChange={changeImageScale}
              />
              <MetadataPanel
                mode={metadataMode}
                available={Boolean(exportMetadata)}
                disabled={busy}
                onChange={setMetadataMode}
              />
              <ExportSection title={t("photoExport.colorSpace")}>
                <div className="grid gap-2 text-xs text-muted-foreground">
                  <label className="flex items-center gap-2">
                    <Checkbox disabled /> {t("photoExport.convertToSrgb")}
                  </label>
                  <label className="flex items-center gap-2">
                    <Checkbox disabled /> {t("photoExport.embedColorProfile")}
                  </label>
                </div>
              </ExportSection>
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
