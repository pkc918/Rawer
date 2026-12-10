import { i18n } from "@/i18n";

export const customProviderProtocols = ["openai-chat", "anthropic", "gemini"] as const;

export type CustomProviderProtocol = (typeof customProviderProtocols)[number] | "openai-responses";

export function isCustomProviderProtocol(value: string): value is CustomProviderProtocol {
  return (
    value === "openai-responses" || customProviderProtocols.some((protocol) => protocol === value)
  );
}

export function isEditableCustomProviderProtocol(
  value: CustomProviderProtocol,
): value is (typeof customProviderProtocols)[number] {
  return customProviderProtocols.some((protocol) => protocol === value);
}

export type CustomProviderDefinition = {
  id: string;
  name: string;
  protocol: CustomProviderProtocol;
  baseUrl: string;
  modelDiscoveryUrl: string | null;
};

export type CustomProviderDraft = {
  providerName: string;
  accountName: string;
  protocol: CustomProviderProtocol;
  baseUrl: string;
  apiKey: string;
};

export type CustomProviderSaveInput = {
  providerName: string;
  accountName: string;
  protocol: CustomProviderProtocol;
  baseUrl: string;
  modelDiscoveryUrl: string | null;
  apiKey: string | null;
};

export function validateApiKey(value: string): string {
  const key = value.trim();
  if (!key) throw new Error(i18n.t("settings.providers.errors.requiredKey"));
  if (/\s/.test(key)) throw new Error(i18n.t("settings.providers.errors.keyWhitespace"));
  if (new TextEncoder().encode(key).length > 2048)
    throw new Error(i18n.t("settings.providers.errors.keyTooLong"));
  return key;
}

function isLoopbackHost(hostname: string) {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function normalizeBaseUrl(value: string) {
  const source = value.trim();
  if (!source) throw new Error(i18n.t("settings.providers.errors.baseUrlRequired"));
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    throw new Error(i18n.t("settings.providers.errors.invalidProviderUrl"));
  }
  const allowedScheme =
    url.protocol === "https:" ||
    (url.protocol === "http:" && isLoopbackHost(url.hostname.toLowerCase()));
  if (!allowedScheme || !url.hostname || url.username || url.password || url.search || url.hash) {
    throw new Error(i18n.t("settings.providers.errors.invalidProviderUrl"));
  }
  return url.toString().replace(/\/+$/, "");
}

export function normalizeCustomProviderDraft(
  draft: CustomProviderDraft,
  accountId?: string,
): CustomProviderSaveInput {
  const providerName = draft.providerName.trim();
  if (!providerName)
    throw new Error(i18n.t("settings.providers.errors.customProviderNameRequired"));
  if (Array.from(providerName).length > 80)
    throw new Error(i18n.t("settings.providers.errors.customProviderNameTooLong"));

  const accountName = draft.accountName.trim();
  if (Array.from(accountName).length > 80)
    throw new Error(i18n.t("settings.providers.errors.accountNameTooLong"));

  if (!isEditableCustomProviderProtocol(draft.protocol))
    throw new Error(i18n.t("settings.providers.errors.unsupportedCompatibility"));

  const baseUrl = normalizeBaseUrl(draft.baseUrl);
  const modelDiscoveryUrl = baseUrl.endsWith("/models") ? baseUrl : `${baseUrl}/models`;

  const apiKey = accountId && !draft.apiKey.trim() ? null : validateApiKey(draft.apiKey);
  return {
    providerName,
    accountName,
    protocol: draft.protocol,
    baseUrl,
    modelDiscoveryUrl,
    apiKey,
  };
}
