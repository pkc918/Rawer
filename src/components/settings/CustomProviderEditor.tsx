import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Eye, EyeOff, LoaderCircle, LockKeyhole } from "lucide-react";
import { useTranslation } from "react-i18next";
import { uiMessage } from "@/i18n/uiText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  customProviderSupportsChat,
  previewCustomProviderModels,
  saveCustomProvider,
  type ProviderStatus,
} from "@/features/settings/model-providers";
import {
  customProviderProtocols,
  isCustomProviderProtocol,
  type CustomProviderProtocol,
} from "@/features/settings/providerParameters";
import { ProviderModels } from "./ProviderModels";
import { ProviderModelPreview } from "./ProviderModelPreview";

export function CustomProviderEditor({
  account,
  onClose,
  onUpdated,
}: {
  account?: ProviderStatus;
  onClose: () => void;
  onUpdated: (status: ProviderStatus) => void;
}) {
  const { t } = useTranslation();
  const custom = account?.customProvider;
  const [currentAccount, setCurrentAccount] = useState<ProviderStatus | undefined>(account);
  const [providerName, setProviderName] = useState(custom?.name ?? "");
  const [accountName, setAccountName] = useState(account?.accountName ?? "");
  const [protocol, setProtocol] = useState<CustomProviderProtocol>(
    custom?.protocol === "openai-responses" ? "openai-chat" : (custom?.protocol ?? "openai-chat"),
  );
  const [baseUrl, setBaseUrl] = useState(custom?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewVersion, setPreviewVersion] = useState(0);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const status = await saveCustomProvider(
        {
          providerName,
          accountName,
          protocol,
          baseUrl,
          apiKey,
        },
        currentAccount?.id,
      );
      setCurrentAccount(status);
      setProviderName(status.customProvider?.name ?? providerName);
      setAccountName(status.accountName);
      setApiKey("");
      setVisible(false);
      onUpdated(status);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : typeof cause === "string"
            ? cause
            : t("settings.providers.custom.saveFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  const adding = !currentAccount;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        closeLabel={t("common.close")}
        className="max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-2xl sm:max-w-xl"
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-xl">
            {t(adding ? "settings.providers.custom.title" : "settings.providers.custom.editTitle")}
          </DialogTitle>
          <DialogDescription className="text-xs leading-5">
            {t(
              adding
                ? "settings.providers.custom.description"
                : "settings.providers.custom.editDescription",
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5 pt-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="custom-provider-name" className="mb-2 block text-sm font-medium">
                {t("settings.providers.custom.providerName")}
              </label>
              <Input
                id="custom-provider-name"
                value={providerName}
                maxLength={80}
                disabled={busy}
                onChange={(event) => {
                  setProviderName(event.target.value);
                  setError("");
                }}
                placeholder={t("settings.providers.custom.providerNameExample")}
                className="h-10 rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor="custom-provider-account" className="mb-2 block text-sm font-medium">
                {t("settings.providers.editor.accountLabel")}
              </label>
              <Input
                id="custom-provider-account"
                value={accountName}
                maxLength={80}
                disabled={busy}
                onChange={(event) => {
                  setAccountName(event.target.value);
                  setError("");
                }}
                placeholder={t("settings.providers.editor.accountExample")}
                className="h-10 rounded-lg text-sm"
              />
            </div>
          </div>
          <div>
            <span className="mb-2 block text-sm font-medium">
              {t("settings.providers.custom.protocol")}
            </span>
            <Tabs
              value={protocol}
              onValueChange={(value) => {
                if (!isCustomProviderProtocol(value)) return;
                setProtocol(value);
                setPreviewVersion((version) => version + 1);
                setError("");
              }}
            >
              <TabsList
                aria-label={t("settings.providers.custom.protocol")}
                className="grid h-10 w-full grid-cols-3 rounded-xl bg-muted/60 p-1"
              >
                {customProviderProtocols.map((value) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    disabled={busy}
                    className="text-xs data-[state=active]:shadow-sm"
                  >
                    {t(`settings.providers.custom.protocols.${value}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {t(`settings.providers.custom.protocolHints.${protocol}`)}
            </p>
            {!customProviderSupportsChat(protocol) && (
              <p className="mt-1 text-xs leading-5 text-amber-700 dark:text-amber-400">
                {t("settings.providers.custom.discoveryOnly")}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="custom-provider-base-url" className="mb-2 block text-sm font-medium">
              {t("settings.providers.custom.baseUrl")}
            </label>
            <Input
              id="custom-provider-base-url"
              type="url"
              autoCapitalize="none"
              spellCheck={false}
              value={baseUrl}
              disabled={busy}
              onChange={(event) => {
                setBaseUrl(event.target.value);
                setPreviewVersion((version) => version + 1);
                setError("");
              }}
              placeholder="https://ai.example.com/v1"
              className="h-10 rounded-lg font-mono text-sm"
            />
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {t("settings.providers.custom.baseUrlHint")}
            </p>
          </div>
          <p className="-mt-2 text-xs leading-5 text-muted-foreground">
            {t("settings.providers.custom.modelsFetchedAutomatically")}
          </p>
          <div>
            <label htmlFor="custom-provider-api-key" className="mb-2 block text-sm font-medium">
              API Key
            </label>
            <div className="relative">
              <Input
                id="custom-provider-api-key"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                autoCapitalize="none"
                spellCheck={false}
                disabled={busy}
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  setPreviewVersion((version) => version + 1);
                  setError("");
                }}
                placeholder={t(
                  adding
                    ? "settings.providers.custom.enterKey"
                    : "settings.providers.editor.keepKey",
                )}
                className="h-10 rounded-lg pr-11 font-mono text-sm"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={busy || !apiKey}
                aria-label={t(
                  visible
                    ? "settings.providers.editor.hideKey"
                    : "settings.providers.editor.showKey",
                )}
                aria-pressed={visible}
                className="absolute top-1 right-1 text-muted-foreground"
                onClick={() => setVisible((value) => !value)}
              >
                {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </Button>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {t(`settings.providers.custom.authHints.${protocol}`)}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {uiMessage(error)}
            </p>
          )}
          <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
            <LockKeyhole aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            {t(
              isTauri()
                ? "settings.providers.editor.secureStorage"
                : "settings.providers.editor.preview",
            )}
          </p>
          {currentAccount ? (
            <ProviderModels
              account={currentAccount}
              busy={busy}
              onBusyChange={setBusy}
              onUpdated={(status) => {
                setCurrentAccount(status);
                onUpdated(status);
              }}
            />
          ) : (
            <ProviderModelPreview
              apiKey={apiKey}
              busy={busy}
              resetKey={previewVersion}
              onBusyChange={setBusy}
              load={() => previewCustomProviderModels({ protocol, baseUrl, apiKey })}
            />
          )}
          <div className="flex items-center justify-end gap-3 pt-1">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              {t(currentAccount ? "common.close" : "common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={
                busy || !providerName.trim() || !baseUrl.trim() || (adding && !apiKey.trim())
              }
            >
              {busy && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
              {t(
                adding
                  ? busy
                    ? "settings.providers.custom.adding"
                    : "settings.providers.custom.addAndFetch"
                  : busy
                    ? "settings.providers.editor.saving"
                    : "settings.providers.custom.saveAndFetch",
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
