import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { uiMessage } from "@/i18n/uiText";
import { Button } from "@/components/ui/button";
import {
  modelCatalogSummary,
  modelProviders,
  refreshProviderModels,
  sortProviderModels,
  type ProviderStatus,
} from "@/features/settings/model-providers";
import { cn } from "@/lib/utils";

export function ProviderModels({
  account,
  busy,
  onBusyChange,
  onUpdated,
}: {
  account: ProviderStatus;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onUpdated: (account: ProviderStatus) => void;
}) {
  const { t, i18n } = useTranslation();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const catalog = account.modelCatalog;
  const canRefresh =
    isTauri() &&
    Boolean(modelProviders.find(({ id }) => id === account.providerId)?.modelDiscovery);
  async function refresh() {
    setRefreshing(true);
    onBusyChange(true);
    setError("");
    try {
      onUpdated(await refreshProviderModels(account.id));
    } catch (cause) {
      setError(typeof cause === "string" ? cause : t("settings.providers.catalog.refreshFailed"));
    } finally {
      setRefreshing(false);
      onBusyChange(false);
    }
  }
  return (
    <section aria-label={t("settings.providers.catalog.title")} className="space-y-2 border-t pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{t("settings.providers.catalog.title")}</h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || !canRefresh}
          onClick={() => void refresh()}
          className="gap-1.5"
        >
          <RefreshCw className={cn("size-3", refreshing && "animate-spin")} aria-hidden="true" />
          {t(
            refreshing
              ? "settings.providers.catalog.refreshing"
              : "settings.providers.catalog.refresh",
          )}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{modelCatalogSummary(catalog, t)}</p>
      {catalog.models.length > 0 && (
        <ul
          className="max-h-40 divide-y overflow-y-auto rounded-lg border"
          aria-label={t("settings.providers.catalog.saved")}
        >
          {sortProviderModels(catalog.models).map((model) => (
            <li key={model.id} className="px-3 py-2">
              <p className="break-all text-sm">{model.name}</p>
              {model.name !== model.id && (
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{model.id}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {catalog.updatedAt !== null && (
        <p className="text-xs text-muted-foreground">
          {t("settings.providers.catalog.updated", {
            date: new Date(catalog.updatedAt).toLocaleString(i18n.resolvedLanguage),
          })}
        </p>
      )}
      {(error || catalog.error) && (
        <p role="status" className="text-xs text-muted-foreground">
          {uiMessage(error || catalog.error || "")}
        </p>
      )}
      {catalog.models.length > 0 && (
        <p className="text-xs leading-5 text-muted-foreground">
          {t("settings.providers.catalog.description")}
        </p>
      )}
    </section>
  );
}
