import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { uiMessage } from "@/i18n/uiText";
import { Button } from "@/components/ui/button";
import { sortProviderModels, type ProviderModel } from "@/features/settings/model-providers";

export function ProviderModelPreview({
  apiKey,
  busy,
  resetKey,
  onBusyChange,
  load,
}: {
  apiKey: string;
  busy: boolean;
  resetKey: number;
  onBusyChange: (busy: boolean) => void;
  load: () => Promise<ProviderModel[]>;
}) {
  const { t } = useTranslation();
  const [fetching, setFetching] = useState(false);
  const [models, setModels] = useState<ProviderModel[] | null>(null);
  const [error, setError] = useState("");
  const desktop = isTauri();

  useEffect(() => {
    setModels(null);
    setError("");
  }, [resetKey]);

  async function fetchModels() {
    if (fetching || busy || !apiKey.trim() || !desktop) return;
    setFetching(true);
    onBusyChange(true);
    setError("");
    try {
      setModels(await load());
    } catch (cause) {
      setError(
        typeof cause === "string"
          ? cause
          : cause instanceof Error
            ? cause.message
            : t("settings.providers.catalog.previewFailed"),
      );
    } finally {
      setFetching(false);
      onBusyChange(false);
    }
  }

  return (
    <section
      aria-label={t("settings.providers.catalog.previewTitle")}
      className="space-y-3 rounded-xl border bg-muted/20 p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">{t("settings.providers.catalog.previewTitle")}</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {t(
              desktop
                ? "settings.providers.catalog.previewHint"
                : "settings.providers.catalog.preview",
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || fetching || !apiKey.trim() || !desktop}
          onClick={() => void fetchModels()}
          className="shrink-0 gap-1.5"
        >
          {fetching ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden="true" />
          )}
          {t(
            fetching
              ? "settings.providers.catalog.fetchingPreview"
              : "settings.providers.catalog.fetchPreview",
          )}
        </Button>
      </div>
      <div aria-live="polite">
        {models !== null && (
          <>
            <p role="status" className="text-xs font-medium">
              {t("settings.providers.catalog.count", { count: models.length })}
            </p>
            {models.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("settings.providers.catalog.previewEmpty")}
              </p>
            ) : (
              <ul
                className="mt-2 max-h-48 divide-y overflow-y-auto rounded-lg border bg-background"
                aria-label={t("settings.providers.catalog.previewModels")}
              >
                {sortProviderModels(models).map((model) => (
                  <li key={model.id} className="px-3 py-2">
                    <p className="break-all text-sm">{model.name}</p>
                    {model.name !== model.id && (
                      <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                        {model.id}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {error && (
          <p role="status" className="text-xs leading-5 text-destructive">
            {uiMessage(error)}
          </p>
        )}
      </div>
    </section>
  );
}
