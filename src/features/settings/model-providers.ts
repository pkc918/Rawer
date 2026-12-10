import { createId } from "@/lib/id";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { TFunction } from "i18next";
import { i18n } from "@/i18n";
import catalog from "./providers.json";
import {
  normalizeCustomProviderEndpoint,
  normalizeCustomProviderDraft,
  validateApiKey,
  type CustomProviderDefinition,
  type CustomProviderDraft,
  type CustomProviderProtocol,
} from "./providerParameters";

export { validateApiKey };

export enum ProviderCategory {
  Partner = "partner",
  Provider = "provider",
}

export type ProviderId = string;
export type ProviderEndpointProtocol = "openai" | "anthropic" | "gemini";
export type ModelProvider = {
  id: ProviderId;
  name: string;
  icon: string;
  monochrome: boolean;
  category: ProviderCategory;
  modelDiscovery: { url: string; format: string } | null;
  endpoints: { name: string; protocol: ProviderEndpointProtocol; url: string }[];
};

const icons = import.meta.glob<string>("../../assets/providers/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

function isProviderEndpointProtocol(value: string): value is ProviderEndpointProtocol {
  return value === "openai" || value === "anthropic" || value === "gemini";
}

export const modelProviders: ModelProvider[] = catalog.map((item) => {
  const category = Object.values(ProviderCategory).find((value) => value === item.category);
  const icon = icons[`../../assets/providers/${item.icon}`];
  if (!category || !icon) throw new Error(`Invalid provider catalog entry: ${item.id}`);
  const endpoints = item.endpoints.map((endpoint) => {
    if (!isProviderEndpointProtocol(endpoint.protocol))
      throw new Error(`Invalid provider endpoint protocol: ${item.id}/${endpoint.name}`);
    return { ...endpoint, protocol: endpoint.protocol };
  });
  return { ...item, category, icon, endpoints };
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
  customProvider?: CustomProviderDefinition | null;
  accountName: string;
  configured: boolean;
  enabled: boolean;
  maskedKey: string | null;
  modelCatalog: ModelCatalog;
};

// The preview retains only display metadata, never the API key itself.
const previewStatuses = new Map<ProviderAccountId, ProviderStatus>();

function customModelProvider(definition: CustomProviderDefinition): ModelProvider {
  const icon = icons["../../assets/providers/custom.svg"];
  if (!icon) throw new Error("Invalid custom provider icon");
  const discoveryFormat =
    definition.protocol === "anthropic"
      ? "anthropic"
      : definition.protocol === "gemini"
        ? "google"
        : "openai";
  const endpointName = {
    "openai-chat": "OpenAI Chat",
    "openai-responses": "OpenAI Responses",
    anthropic: "Anthropic Messages",
    gemini: "Gemini API",
  }[definition.protocol];
  const endpointProtocol: ProviderEndpointProtocol =
    definition.protocol === "anthropic"
      ? "anthropic"
      : definition.protocol === "gemini"
        ? "gemini"
        : "openai";
  return {
    id: definition.id,
    name: definition.name,
    icon,
    monochrome: true,
    category: ProviderCategory.Provider,
    modelDiscovery: definition.modelDiscoveryUrl
      ? { url: definition.modelDiscoveryUrl, format: discoveryFormat }
      : null,
    endpoints: [{ name: endpointName, protocol: endpointProtocol, url: definition.baseUrl }],
  };
}

export function customProviderSupportsChat(protocol: CustomProviderProtocol): boolean {
  return (
    protocol === "openai-chat" ||
    protocol === "openai-responses" ||
    protocol === "anthropic" ||
    protocol === "gemini"
  );
}

export function modelProvidersFor(statuses: readonly ProviderStatus[]): ModelProvider[] {
  const providers = new Map(modelProviders.map((provider) => [provider.id, provider]));
  for (const status of statuses) {
    const custom = status.customProvider;
    if (custom && !providers.has(custom.id)) providers.set(custom.id, customModelProvider(custom));
  }
  return [...providers.values()];
}

export function providerForStatus(status: ProviderStatus): ModelProvider | undefined {
  return (
    modelProviders.find(({ id }) => id === status.providerId) ??
    (status.customProvider ? customModelProvider(status.customProvider) : undefined)
  );
}

export function addedProviders(statuses: ProviderStatus[]) {
  return statuses.flatMap((status) => {
    const provider = providerForStatus(status);
    return status.configured && provider ? [{ ...provider, ...status }] : [];
  });
}

export type AvailableModel = ProviderModel & {
  value: string;
  accountId: ProviderAccountId;
  accountName: string;
};

export function availableModelGroups(statuses: ProviderStatus[]) {
  return modelProvidersFor(statuses).flatMap((provider) => {
    const accounts = statuses.filter(
      (status) =>
        status.providerId === provider.id &&
        status.configured &&
        status.enabled &&
        (!status.customProvider || customProviderSupportsChat(status.customProvider.protocol)),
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

export async function saveProviderKey(
  providerId: ProviderId,
  value: string,
  accountName = "",
  accountId?: ProviderAccountId,
  customProvider?: CustomProviderDefinition | null,
): Promise<ProviderStatus> {
  if (
    !modelProviders.some(({ id }) => id === providerId) &&
    (!customProvider || customProvider.id !== providerId)
  )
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
    customProvider: previous?.customProvider ?? customProvider,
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

export async function saveCustomProvider(
  draft: CustomProviderDraft,
  accountId?: ProviderAccountId,
): Promise<ProviderStatus> {
  const input = normalizeCustomProviderDraft(draft, accountId);
  if (isTauri())
    return invoke("save_custom_model_provider", {
      providerName: input.providerName,
      accountName: input.accountName,
      protocol: input.protocol,
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      accountId: accountId ?? null,
    });

  const previous = accountId ? previewStatuses.get(accountId) : undefined;
  if (accountId && !previous?.customProvider)
    throw new Error(i18n.t("settings.providers.errors.missingAccount"));
  const id = accountId ?? createId();
  const providerId = previous?.customProvider?.id ?? `custom-${createId()}`;
  const customProvider: CustomProviderDefinition = {
    id: providerId,
    name: input.providerName,
    protocol: input.protocol,
    baseUrl: input.baseUrl,
    modelDiscoveryUrl: input.modelDiscoveryUrl,
  };
  const chars = Array.from(input.apiKey ?? "");
  const status: ProviderStatus = {
    id,
    providerId,
    customProvider,
    accountName: input.accountName,
    modelCatalog: { models: [], state: "preview", updatedAt: null, error: null },
    configured: true,
    enabled: previous?.enabled ?? true,
    maskedKey:
      input.apiKey === null && previous
        ? previous.maskedKey
        : chars.length > 8
          ? `••••${chars.slice(-4).join("")}`
          : "••••••••",
  };
  previewStatuses.set(status.id, status);
  return status;
}

export async function previewProviderModels(
  providerId: ProviderId,
  value: string,
): Promise<ProviderModel[]> {
  if (!modelProviders.some(({ id }) => id === providerId))
    throw new Error(i18n.t("settings.providers.errors.unsupportedProvider"));
  const apiKey = validateApiKey(value);
  if (!isTauri()) throw new Error(i18n.t("settings.providers.catalog.preview"));
  return invoke("preview_model_provider_models", { providerId, apiKey });
}

export async function previewCustomProviderModels(
  draft: Pick<CustomProviderDraft, "protocol" | "baseUrl" | "apiKey">,
): Promise<ProviderModel[]> {
  const endpoint = normalizeCustomProviderEndpoint(draft.protocol, draft.baseUrl);
  const apiKey = validateApiKey(draft.apiKey);
  if (!isTauri()) throw new Error(i18n.t("settings.providers.catalog.preview"));
  return invoke("preview_custom_model_provider_models", {
    protocol: endpoint.protocol,
    baseUrl: endpoint.baseUrl,
    apiKey,
  });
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
