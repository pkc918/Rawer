import { createId } from "@/lib/id";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { TFunction } from "i18next";
import { i18n } from "@/i18n";
import catalog from "./providers.json";

export enum ProviderCategory {
  Partner = "partner",
  Provider = "provider",
}

export type ProviderId = string;
export type ModelProvider = {
  id: ProviderId;
  name: string;
  icon: string;
  monochrome: boolean;
  category: ProviderCategory;
  modelDiscovery: { url: string; format: string } | null;
  endpoints: { name: string; url: string }[];
};

const icons = import.meta.glob<string>("../../assets/providers/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

export const modelProviders: ModelProvider[] = catalog.map((item) => {
  const category = Object.values(ProviderCategory).find((value) => value === item.category);
  const icon = icons[`../../assets/providers/${item.icon}`];
  if (!category || !icon) throw new Error(`Invalid provider catalog entry: ${item.id}`);
  return { ...item, category, icon };
});

export type ProviderAccountId = string;
export type ProviderModel = { id: string; name: string; createdAt?: number | string };

/** Provider creation times take priority; equal or unknown dates retain the API's order. */
export function sortProviderModels<T extends ProviderModel>(models: readonly T[]): T[] {
  const createdAt = (model: ProviderModel) => {
    const timestamp =
      typeof model.createdAt === "number"
        ? model.createdAt * 1000
        : typeof model.createdAt === "string"
          ? Date.parse(model.createdAt)
          : NaN;
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0;
  };
  return [...models].sort((a, b) => createdAt(b) - createdAt(a));
}
export type ModelCatalog = {
  models: ProviderModel[];
  state: "notLoaded" | "ready" | "error" | "unsupported" | "preview";
  updatedAt: number | null;
  error: string | null;
};

export type ProviderStatus = {
  id: ProviderAccountId;
  providerId: ProviderId;
  accountName: string;
  configured: boolean;
  enabled: boolean;
  maskedKey: string | null;
  modelCatalog: ModelCatalog;
};

// The preview retains only display metadata, never the API key itself.
const previewStatuses = new Map<ProviderAccountId, ProviderStatus>();

export function addedProviders(statuses: ProviderStatus[]) {
  return statuses.flatMap((status) => {
    const provider = modelProviders.find(({ id }) => id === status.providerId);
    return status.configured && provider ? [{ ...provider, ...status }] : [];
  });
}

export type AvailableModel = ProviderModel & {
  value: string;
  accountId: ProviderAccountId;
  accountName: string;
};

export function availableModelGroups(statuses: ProviderStatus[]) {
  return modelProviders.flatMap((provider) => {
    const accounts = statuses.filter(
      (status) => status.providerId === provider.id && status.configured && status.enabled,
    );
    const models = accounts.flatMap((account) => {
      const seen = new Set<string>();
      return account.modelCatalog.models.flatMap((model) => {
        if (!model.id.trim() || seen.has(model.id)) return [];
        seen.add(model.id);
        return [
          {
            ...model,
            value: JSON.stringify([account.id, model.id]),
            accountId: account.id,
            accountName: account.accountName || account.maskedKey || "未命名账号",
          },
        ];
      });
    });
    return models.length
      ? [{ provider, models: sortProviderModels(models), multipleAccounts: accounts.length > 1 }]
      : [];
  });
}

export async function loadProviderStatuses(): Promise<ProviderStatus[]> {
  if (isTauri()) return invoke("load_model_provider_statuses");
  return [...previewStatuses.values()];
}

export function validateApiKey(value: string): string {
  const key = value.trim();
  if (!key) throw new Error(i18n.t("settings.providers.errors.requiredKey"));
  if (/\s/.test(key)) throw new Error(i18n.t("settings.providers.errors.keyWhitespace"));
  if (new TextEncoder().encode(key).length > 2048)
    throw new Error(i18n.t("settings.providers.errors.keyTooLong"));
  return key;
}

export async function saveProviderKey(
  providerId: ProviderId,
  value: string,
  accountName = "",
  accountId?: ProviderAccountId,
): Promise<ProviderStatus> {
  if (!modelProviders.some(({ id }) => id === providerId))
    throw new Error(i18n.t("settings.providers.errors.unsupportedProvider"));
  const name = accountName.trim();
  if (Array.from(name).length > 80)
    throw new Error(i18n.t("settings.providers.errors.accountNameTooLong"));
  const apiKey = accountId && !value.trim() ? null : validateApiKey(value);
  if (isTauri())
    return invoke("save_model_provider_key", {
      providerId,
      apiKey,
      accountName: name,
      accountId: accountId ?? null,
    });
  const previous = accountId ? previewStatuses.get(accountId) : undefined;
  if (accountId && (!previous || previous.providerId !== providerId))
    throw new Error(i18n.t("settings.providers.errors.missingAccount"));
  const chars = Array.from(apiKey ?? "");
  const status: ProviderStatus = {
    id: accountId ?? createId(),
    providerId,
    accountName: name,
    modelCatalog:
      apiKey === null
        ? previous!.modelCatalog
        : { models: [], state: "preview", updatedAt: null, error: null },
    configured: true,
    enabled: previous?.enabled ?? true,
    maskedKey:
      apiKey === null
        ? previous!.maskedKey
        : chars.length > 8
          ? `••••${chars.slice(-4).join("")}`
          : "••••••••",
  };
  previewStatuses.set(status.id, status);
  return status;
}

export async function setProviderEnabled(
  accountId: ProviderAccountId,
  enabled: boolean,
): Promise<void> {
  if (isTauri()) await invoke("set_model_provider_enabled", { accountId, enabled });
  else {
    const status = previewStatuses.get(accountId);
    if (!status?.configured) throw new Error(i18n.t("settings.providers.errors.missingAccount"));
    previewStatuses.set(accountId, { ...status, enabled });
  }
}

export async function deleteProviderKey(accountId: ProviderAccountId): Promise<void> {
  if (isTauri()) await invoke("delete_model_provider_key", { accountId });
  else previewStatuses.delete(accountId);
}

export async function refreshProviderModels(accountId: ProviderAccountId): Promise<ProviderStatus> {
  if (isTauri()) return invoke("refresh_model_provider_models", { accountId });
  const status = previewStatuses.get(accountId);
  if (!status) throw new Error(i18n.t("settings.providers.errors.missingAccount"));
  return status;
}

export function modelCatalogSummary(catalog: ModelCatalog, t: TFunction): string {
  if (catalog.updatedAt !== null)
    return t(
      catalog.state === "error"
        ? "settings.providers.catalog.countWithError"
        : "settings.providers.catalog.count",
      {
        count: catalog.models.length,
      },
    );
  switch (catalog.state) {
    case "unsupported":
      return t("settings.providers.catalog.unsupported");
    case "error":
      return t("settings.providers.catalog.failed");
    case "preview":
      return t("settings.providers.catalog.preview");
    default:
      return t("settings.providers.catalog.notLoaded");
  }
}
