import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { RefreshCw } from "lucide-react";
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
      setError(typeof cause === "string" ? cause : "无法更新模型列表，请重试。");
    } finally {
      setRefreshing(false);
      onBusyChange(false);
    }
  }
  return (
    <section aria-label="模型列表" className="space-y-2 border-t pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-medium">模型列表</h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || !canRefresh}
          onClick={() => void refresh()}
          className="h-7 gap-1.5 text-xs"
        >
          <RefreshCw className={cn("size-3", refreshing && "animate-spin")} aria-hidden="true" />
          {refreshing ? "正在获取…" : "刷新列表"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{modelCatalogSummary(catalog)}</p>
      {catalog.models.length > 0 && (
        <ul
          className="max-h-40 divide-y overflow-y-auto rounded-lg border"
          aria-label="已保存的模型"
        >
          {sortProviderModels(catalog.models).map((model) => (
            <li key={model.id} className="px-3 py-2">
              <p className="break-all text-xs">{model.name}</p>
              {model.name !== model.id && (
                <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">
                  {model.id}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {catalog.updatedAt !== null && (
        <p className="text-[11px] text-muted-foreground">
          更新于 {new Date(catalog.updatedAt).toLocaleString()}
        </p>
      )}
      {(error || catalog.error) && (
        <p role="status" className="text-xs text-muted-foreground">
          {error || catalog.error}
        </p>
      )}
      {catalog.models.length > 0 && (
        <p className="text-[11px] leading-5 text-muted-foreground">
          供应商返回的模型目录；实际调用受账号权限与额度限制。
        </p>
      )}
    </section>
  );
}
