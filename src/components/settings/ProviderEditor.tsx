import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Trash2 } from "lucide-react";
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
  saveProviderKey,
  type ProviderId,
  type ProviderStatus,
} from "@/features/settings/model-providers";
import { ProviderModels } from "./ProviderModels";
import { ProviderIcon } from "./ProviderIcon";

export function ProviderEditor({
  providerId,
  account,
  onClose,
  onSaved,
  onRemoved,
  onUpdated,
}: {
  providerId: ProviderId;
  account?: ProviderStatus;
  onClose: () => void;
  onSaved: (status: ProviderStatus) => void;
  onRemoved: (id: ProviderId) => void;
  onUpdated: (status: ProviderStatus) => void;
}) {
  const selected = providerId;
  const adding = !account;
  const [accountName, setAccountName] = useState(account?.accountName ?? "");
  const [draft, setDraft] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const provider = modelProviders.find(({ id }) => id === selected)!;

  async function save() {
    if (busy || !selected) return;
    setBusy(true);
    setError("");
    try {
      onSaved(await saveProviderKey(selected, draft, accountName, account?.id));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : typeof cause === "string"
            ? cause
            : "保存失败，请重试。",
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
      setError(typeof cause === "string" ? cause : "移除失败，请重试。");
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
          className="max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-2xl sm:max-w-xl"
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>{`${adding ? "配置" : "编辑"} ${provider.name}`}</DialogTitle>
            <DialogDescription>
              {adding
                ? `填写 ${provider.name} 的访问凭据，完成添加。`
                : "修改账号备注、替换访问凭据，或移除此账号配置。"}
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
              <span className="text-sm font-medium">{provider.name}</span>
            </div>
            <div>
              <label htmlFor="provider-account-name" className="mb-2 block text-xs font-medium">
                账号备注（可选）
              </label>
              <Input
                id="provider-account-name"
                value={accountName}
                disabled={busy}
                onChange={(event) => {
                  setAccountName(event.target.value);
                  setError("");
                }}
                placeholder="例如：个人账号、工作账号"
                className="h-10 rounded-lg text-xs"
              />
            </div>
            <div>
              <label htmlFor="provider-api-key" className="mb-2 block text-xs font-medium">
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
                    setError("");
                  }}
                  placeholder={adding ? `输入 ${provider.name} API Key` : "留空保留当前 Key"}
                  aria-invalid={Boolean(error)}
                  aria-describedby="provider-key-hint"
                  className="h-10 rounded-lg pr-11 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy || !draft}
                  aria-label={visible ? "隐藏 API Key" : "显示 API Key"}
                  aria-pressed={visible}
                  className="absolute top-1 right-1 text-muted-foreground"
                  onClick={() => setVisible((value) => !value)}
                >
                  {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
              <p id="provider-key-hint" className="mt-2 text-xs leading-5 text-muted-foreground">
                {adding
                  ? "保存后自动获取模型列表，不发起对话或生成请求。"
                  : "完整 Key 不会回显；保存前，原有凭据会继续保留。"}
              </p>
            </div>
            <section
              aria-label="API 端点"
              className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 text-xs leading-6"
            >
              <h3 className="text-muted-foreground">端点</h3>
              <dl className="min-w-0 space-y-2">
                {provider.endpoints.map((endpoint) => (
                  <div
                    key={endpoint.name}
                    className="grid min-w-0 gap-x-4 gap-y-0.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]"
                  >
                    <dt className="text-muted-foreground">{endpoint.name}</dt>
                    <dd className="min-w-0 select-text break-all font-mono text-foreground/80">
                      {endpoint.url}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            {account && (
              <ProviderModels
                account={account}
                busy={busy}
                onBusyChange={setBusy}
                onUpdated={onUpdated}
              />
            )}
            {error && !removeOpen && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
            <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <LockKeyhole aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {isTauri()
                ? "Key 仅保存在此设备的系统凭据存储中。"
                : "当前为预览模式，不会保存真实 Key。"}
            </p>
            <div className="flex items-center justify-between gap-3 pt-1">
              {adding ? (
                <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
                  取消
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
                  移除账号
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
                {adding ? "添加供应商" : "保存修改"}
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
              移除 {provider.name} {account?.accountName || account?.maskedKey}？
            </AlertDialogTitle>
            <AlertDialogDescription>
              仅删除此账号配置及其保存的 Key，不影响同一供应商的其他账号。
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
              {busy ? "正在移除…" : "移除账号"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
