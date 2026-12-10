import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { uiMessage } from "@/i18n/uiText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  deleteProviderKey,
  modelProviders,
  previewProviderModels,
  providerForStatus,
  saveProviderKey,
  type ProviderId,
  type ProviderStatus,
} from "@/features/settings/model-providers";
import { ProviderModels } from "./ProviderModels";
import { ProviderIcon } from "./ProviderIcon";
import { ProviderModelPreview } from "./ProviderModelPreview";

export function ProviderEditor({
  providerId,
  account,
  onClose,
  onSaved,
  onRemoved,
  onUpdated,
  onEditCustom,
}: {
  providerId: ProviderId;
  account?: ProviderStatus;
  onClose: () => void;
  onSaved: (status: ProviderStatus) => void;
  onRemoved: (id: ProviderId) => void;
  onUpdated: (status: ProviderStatus) => void;
  onEditCustom: (account: ProviderStatus) => void;
}) {
  const { t } = useTranslation();
  const selected = providerId;
  const adding = !account;
  const [accountName, setAccountName] = useState(account?.accountName ?? "");
  const [draft, setDraft] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewVersion, setPreviewVersion] = useState(0);
  const [removeOpen, setRemoveOpen] = useState(false);
  const provider =
    (account ? providerForStatus(account) : undefined) ??
    modelProviders.find(({ id }) => id === selected)!;

  async function save() {
    if (busy || !selected) return;
    setBusy(true);
    setError("");
    try {
      onSaved(
        await saveProviderKey(selected, draft, accountName, account?.id, account?.customProvider),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : typeof cause === "string"
            ? cause
            : t("settings.providers.editor.saveFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy || !account) return;
    setBusy(true);
    setError("");
    try {
      await deleteProviderKey(account.id);
      onRemoved(account.id);
    } catch (cause) {
      setError(typeof cause === "string" ? cause : t("settings.providers.editor.removeFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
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
              {t(
                adding ? "settings.providers.editor.configure" : "settings.providers.editor.edit",
                { provider: provider.name },
              )}
            </DialogTitle>
            <DialogDescription className="text-xs leading-5">
              {adding
                ? t("settings.providers.editor.setupDescription", { provider: provider.name })
                : t("settings.providers.editor.editDescription")}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-5 pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="flex items-center gap-3 rounded-xl bg-muted/40 p-3">
              <ProviderIcon provider={provider} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{provider.name}</span>
              {account?.customProvider && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="gap-1.5 text-muted-foreground"
                  onClick={() => onEditCustom(account)}
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  {t("settings.providers.custom.edit")}
                </Button>
              )}
            </div>
            <div>
              <label htmlFor="provider-account-name" className="mb-2 block text-sm font-medium">
                {t("settings.providers.editor.accountLabel")}
              </label>
              <Input
                id="provider-account-name"
                value={accountName}
                disabled={busy}
                onChange={(event) => {
                  setAccountName(event.target.value);
                  setError("");
                }}
                placeholder={t("settings.providers.editor.accountExample")}
                className="h-10 rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor="provider-api-key" className="mb-2 block text-sm font-medium">
                API Key
              </label>
              <div className="relative">
                <Input
                  id="provider-api-key"
                  type={visible ? "text" : "password"}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={busy}
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    setPreviewVersion((version) => version + 1);
                    setError("");
                  }}
                  placeholder={
                    adding
                      ? t("settings.providers.editor.enterKey", { provider: provider.name })
                      : t("settings.providers.editor.keepKey")
                  }
                  aria-invalid={Boolean(error)}
                  aria-describedby="provider-key-hint"
                  className="h-10 rounded-lg pr-11 font-mono text-sm"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy || !draft}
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
              <p id="provider-key-hint" className="mt-2 text-xs leading-5 text-muted-foreground">
                {t(
                  adding
                    ? "settings.providers.editor.fetchHint"
                    : "settings.providers.editor.existingHint",
                )}
              </p>
            </div>
            <section
              aria-label={t("settings.providers.editor.endpoints")}
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 text-sm leading-6"
            >
              <h3 className="text-muted-foreground">{t("settings.providers.editor.endpoint")}</h3>
              <dl className="min-w-0 space-y-2">
                {provider.endpoints.map((endpoint) => (
                  <div
                    key={endpoint.name}
                    className="grid min-w-0 gap-x-4 gap-y-0.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]"
                  >
                    <dt className="text-muted-foreground">{uiMessage(endpoint.name)}</dt>
                    <dd className="min-w-0 select-text break-all font-mono text-foreground/80">
                      {endpoint.url}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            {account ? (
              <ProviderModels
                account={account}
                busy={busy}
                onBusyChange={setBusy}
                onUpdated={onUpdated}
              />
            ) : (
              <ProviderModelPreview
                apiKey={draft}
                busy={busy}
                resetKey={previewVersion}
                onBusyChange={setBusy}
                load={() => previewProviderModels(selected, draft)}
              />
            )}
            {error && !removeOpen && (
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
            <div className="flex items-center justify-between gap-3 pt-1">
              {adding ? (
                <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
                  {t("common.cancel")}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    setError("");
                    setRemoveOpen(true);
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  {t("settings.providers.editor.remove")}
                </Button>
              )}
              <Button
                type="submit"
                disabled={
                  busy ||
                  (adding
                    ? !draft.trim()
                    : !draft.trim() && accountName.trim() === account.accountName)
                }
              >
                {busy && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                {t(adding ? "settings.providers.add" : "settings.providers.editor.save")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={removeOpen}
        onOpenChange={(open) => {
          if (!busy) {
            setRemoveOpen(open);
            setError("");
          }
        }}
      >
        <AlertDialogContent className="rounded-2xl sm:max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("settings.providers.editor.confirmRemove", {
                provider: provider.name,
                account: account?.accountName || account?.maskedKey || "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-5">
              {t("settings.providers.editor.removeDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {uiMessage(error)}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
              {t(busy ? "settings.providers.editor.removing" : "settings.providers.editor.remove")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
