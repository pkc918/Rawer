import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { ChevronDown, ChevronRight, LoaderCircle, Plus, ServerCog } from "lucide-react";
import { useTranslation } from "react-i18next";
import { uiMessage } from "@/i18n/uiText";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  addedProviders,
  loadProviderStatuses,
  modelProviders,
  modelCatalogSummary,
  setProviderEnabled,
  type ProviderId,
  type ProviderAccountId,
  type ProviderStatus,
} from "@/features/settings/model-providers";
import { cn } from "@/lib/utils";
import { ProviderIcon } from "./ProviderIcon";
import { ProviderEditor } from "./ProviderEditor";
import { ProviderPicker } from "./ProviderPicker";
import { CustomProviderEditor } from "./CustomProviderEditor";

export function ModelSettings() {
  const { t } = useTranslation();
  const [addOpen, setAddOpen] = useState(false);
  const [customEditor, setCustomEditor] = useState<{ account?: ProviderStatus } | null>(null);
  const [statuses, setStatuses] = useState<ProviderStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busyId, setBusyId] = useState<ProviderAccountId | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{ providerId: ProviderId; account?: ProviderStatus } | null>(
    null,
  );
  const providers = addedProviders(statuses);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    void loadProviderStatuses().then(
      (result) => {
        if (active) {
          setStatuses(result);
          setLoading(false);
        }
      },
      (cause: unknown) => {
        if (active) {
          setLoadError(typeof cause === "string" ? cause : t("settings.providers.loadFailed"));
          setLoading(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, t]);

  async function toggle(id: ProviderAccountId, enabled: boolean) {
    if (busyId) return;
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      await setProviderEnabled(id, enabled);
      setStatuses((current) =>
        current.map((item) => (item.id === id ? { ...item, enabled } : item)),
      );
    } catch (cause) {
      setError(typeof cause === "string" ? cause : t("settings.providers.updateFailed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <header className="mb-7 flex flex-wrap items-start justify-between gap-4 pr-5">
        <div>
          <h2
            id="settings-providers-heading"
            tabIndex={-1}
            className="text-xl font-semibold tracking-tight outline-none"
          >
            {t("settings.providers.title")}
          </h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {t("settings.providers.description")}
          </p>
        </div>
      </header>
      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/20 p-4 text-sm"
        >
          <p className="flex-1 text-xs text-destructive">{uiMessage(loadError)}</p>
          <Button variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>
            {t("settings.providers.retry")}
          </Button>
        </div>
      ) : loading ? (
        <p role="status" className="flex items-center gap-2 py-12 text-xs text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t("settings.providers.loading")}
        </p>
      ) : providers.length ? (
        <section aria-label={t("settings.providers.addedList")}>
          <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
            <h3>{t("settings.providers.added")}</h3>
            <span className="rounded-md bg-muted px-1.5 py-0.5 tabular-nums">
              {providers.length}
            </span>
          </div>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {providers.map((provider) => (
              <li
                key={provider.id}
                className="flex min-w-0 items-center gap-2 pr-4 transition-colors hover:bg-muted/30"
              >
                <Button
                  type="button"
                  variant="ghost"
                  disabled={Boolean(busyId)}
                  aria-label={t("settings.providers.editAccount", {
                    provider: provider.name,
                    account: provider.accountName || provider.maskedKey || "",
                  })}
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setEditor({ providerId: provider.providerId, account: provider });
                  }}
                  className="h-auto min-w-0 flex-1 justify-start gap-4 rounded-none px-5 py-4 text-left font-normal hover:bg-transparent"
                >
                  <ProviderIcon provider={provider} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{provider.name}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        API Key
                      </span>
                    </span>
                    <span className="mt-1.5 block truncate text-sm text-muted-foreground">
                      {provider.accountName || t("settings.providers.unnamed")} ·{" "}
                      {t(
                        provider.enabled
                          ? "settings.providers.enabled"
                          : "settings.providers.disabled",
                      )}{" "}
                      · {modelCatalogSummary(provider.modelCatalog, t)}
                    </span>
                  </span>
                  <span className="hidden items-center gap-2.5 pl-2 sm:flex">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        provider.enabled ? "bg-emerald-600" : "bg-muted-foreground/40",
                      )}
                    />
                    <span className="font-mono text-sm text-muted-foreground">
                      {provider.maskedKey ?? "••••••••"}
                    </span>
                  </span>
                </Button>
                {busyId === provider.id && (
                  <LoaderCircle
                    aria-label={t("settings.providers.savingStatus")}
                    className="size-3.5 animate-spin text-muted-foreground"
                  />
                )}
                <Switch
                  aria-label={t("settings.providers.enableAccount", {
                    provider: provider.name,
                    account: provider.accountName || provider.maskedKey || "",
                  })}
                  checked={provider.enabled}
                  disabled={Boolean(busyId)}
                  onCheckedChange={(enabled) => void toggle(provider.id, enabled)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("settings.providers.accountDetails", {
                    provider: provider.name,
                    account: provider.accountName || provider.maskedKey || "",
                  })}
                  disabled={Boolean(busyId)}
                  onClick={() => setEditor({ providerId: provider.providerId, account: provider })}
                  className="text-muted-foreground"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-6 text-xs text-muted-foreground">
          {t("settings.providers.empty")}
        </p>
      )}
      <Collapsible open={addOpen} onOpenChange={setAddOpen} className="pt-3">
        <div className="flex items-center justify-between gap-3">
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              disabled={loading || Boolean(loadError) || Boolean(busyId)}
              className="group -ml-2 gap-2 text-muted-foreground"
            >
              <Plus aria-hidden="true" className="size-3.5" />
              {t("settings.providers.add")}
              <ChevronDown
                aria-hidden="true"
                className="size-3.5 transition-transform group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || Boolean(loadError) || Boolean(busyId)}
            className="gap-2"
            onClick={() => {
              setError("");
              setNotice("");
              setEditor(null);
              setCustomEditor({});
            }}
          >
            <ServerCog aria-hidden="true" className="size-3.5" />
            {t("settings.providers.custom.open")}
          </Button>
        </div>
        <CollapsibleContent>
          <div className="pt-3">
            <ProviderPicker
              providers={modelProviders}
              onSelect={(id) => {
                setError("");
                setNotice("");
                setEditor({ providerId: id });
              }}
            />
          </div>
        </CollapsibleContent>
      </Collapsible>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {uiMessage(error)}
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      )}
      {!isTauri() && (
        <p className="text-xs leading-5 text-muted-foreground">
          {t("settings.providers.browserPreview")}
        </p>
      )}
      {editor && (
        <ProviderEditor
          key={editor.account?.id ?? `new-${editor.providerId}`}
          providerId={editor.providerId}
          account={editor.account}
          onClose={() => setEditor(null)}
          onEditCustom={(account) => {
            setEditor(null);
            setCustomEditor({ account });
          }}
          onUpdated={(status) => {
            setStatuses((current) =>
              current.map((item) => (item.id === status.id ? status : item)),
            );
            setEditor((current) =>
              current?.account?.id === status.id ? { ...current, account: status } : current,
            );
          }}
          onSaved={(status) => {
            setStatuses((current) =>
              current.some(({ id }) => id === status.id)
                ? current.map((item) => (item.id === status.id ? status : item))
                : [...current, status],
            );
            setNotice(t("settings.providers.saved"));
            setEditor(null);
          }}
          onRemoved={(id) => {
            setStatuses((current) => current.filter((item) => item.id !== id));
            setNotice(t("settings.providers.removed"));
            setEditor(null);
          }}
        />
      )}
      {customEditor && (
        <CustomProviderEditor
          account={customEditor.account}
          onClose={() => setCustomEditor(null)}
          onSaved={(status) => {
            setStatuses((current) =>
              current.some(({ id }) => id === status.id)
                ? current.map((item) => (item.id === status.id ? status : item))
                : [...current, status],
            );
            setNotice(t("settings.providers.saved"));
            setCustomEditor(null);
          }}
        />
      )}
    </div>
  );
}
