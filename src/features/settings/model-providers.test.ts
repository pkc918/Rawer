import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { defaultLocale, i18n } from "@/i18n";
import {
  deleteProviderKey,
  addedProviders,
  loadProviderStatuses,
  modelProviders,
  previewCustomProviderModels,
  previewProviderModels,
  saveProviderKey,
  setProviderEnabled,
  ProviderCategory,
  refreshProviderModels,
  modelCatalogSummary,
  availableModelGroups,
  modelProvidersFor,
  providerForStatus,
  saveCustomProvider,
  sortProviderModels,
  customProviderSupportsChat,
  type ProviderStatus,
} from "./model-providers";
import type { CustomProviderDefinition } from "./providerParameters";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: vi.fn() }));

function modelAccount(overrides: Partial<ProviderStatus> = {}): ProviderStatus {
  return {
    id: "deepseek-personal",
    providerId: "deepseek",
    accountName: "个人",
    configured: true,
    enabled: true,
    maskedKey: "••••1234",
    modelCatalog: {
      state: "ready",
      updatedAt: 123,
      error: null,
      models: [{ id: "chat-model", name: "Chat Model" }],
    },
    ...overrides,
  };
}

describe("available chat models", () => {
  it("sorts model creation times newest first across provider accounts without mutating the catalog", () => {
    const old = { id: "z-old", name: "Old", createdAt: 1704067200 };
    const recent = { id: "a-new", name: "New", createdAt: "2026-01-01T00:00:00Z" };
    const sameTime = { id: "same-time", name: "Same time", createdAt: "2024-01-01T00:00:00Z" };
    const models = [old, recent, sameTime];
    expect(sortProviderModels(models).map((model) => model.id)).toEqual([
      "a-new",
      "z-old",
      "same-time",
    ]);
    expect(models).toEqual([old, recent, sameTime]);
    const [group] = availableModelGroups([
      modelAccount({
        modelCatalog: { models: [old], state: "ready", updatedAt: 123, error: null },
      }),
      modelAccount({
        id: "work",
        modelCatalog: { models: [recent], state: "ready", updatedAt: 123, error: null },
      }),
    ]);
    expect(group.models.map((model) => model.id)).toEqual(["a-new", "z-old"]);
  });

  it("preserves provider order for models without usable creation times", () => {
    const models = [
      { id: "z-first", name: "First" },
      { id: "a-second", name: "Second", createdAt: "invalid-date" },
      { id: "m-third", name: "Third", createdAt: 0 },
    ];
    expect(sortProviderModels(models)).toEqual(models);
  });

  it("groups enabled accounts by provider and excludes unavailable accounts and empty groups", () => {
    const groups = availableModelGroups([
      modelAccount({ id: "openai-personal", providerId: "openai" }),
      modelAccount(),
      modelAccount({ id: "disabled", enabled: false }),
      modelAccount({ id: "unconfigured", configured: false }),
      modelAccount({ id: "unknown", providerId: "unknown" }),
      modelAccount({
        id: "empty",
        providerId: "anthropic",
        modelCatalog: {
          models: [],
          state: "notLoaded",
          updatedAt: null,
          error: null,
        },
      }),
    ]);
    expect(groups.map((group) => group.provider.name)).toEqual(["DeepSeek", "OpenAI"]);
    expect(groups.flatMap((group) => group.models.map((model) => model.accountId))).toEqual([
      "deepseek-personal",
      "openai-personal",
    ]);
  });

  it("keeps the account identity when the same model is available from multiple accounts", () => {
    const [group] = availableModelGroups([
      modelAccount(),
      modelAccount({ id: "deepseek-work", accountName: "工作" }),
    ]);
    expect(group.multipleAccounts).toBe(true);
    expect(group.models.map((model) => model.accountName)).toEqual(["个人", "工作"]);
    expect(new Set(group.models.map((model) => model.value)).size).toBe(2);
    expect(group.models.map((model) => JSON.parse(model.value))).toEqual([
      ["deepseek-personal", "chat-model"],
      ["deepseek-work", "chat-model"],
    ]);
  });

  it("includes saved custom providers in model groups", () => {
    const customProvider: CustomProviderDefinition = {
      id: "custom-50c590bd42c94a8bbfc2f68aa96f2c4e",
      name: "Team gateway",
      protocol: "openai-chat",
      baseUrl: "https://models.example.com/v1",
      modelDiscoveryUrl: "https://models.example.com/v1/models",
    };
    const status = modelAccount({
      id: "custom-account",
      providerId: customProvider.id,
      customProvider,
    });
    expect(providerForStatus(status)?.name).toBe("Team gateway");
    expect(modelProvidersFor([status]).map(({ id }) => id)).toContain(customProvider.id);
    expect(availableModelGroups([status])[0].provider.name).toBe("Team gateway");

    const anthropic = modelAccount({
      id: "anthropic-account",
      providerId: "custom-anthropic",
      customProvider: {
        ...customProvider,
        id: "custom-anthropic",
        name: "Anthropic gateway",
        protocol: "anthropic",
      },
    });
    expect(providerForStatus(anthropic)?.modelDiscovery?.format).toBe("anthropic");
    expect(availableModelGroups([anthropic])[0].provider.name).toBe("Anthropic gateway");

    const gemini = modelAccount({
      id: "gemini-account",
      providerId: "custom-gemini",
      customProvider: {
        ...customProvider,
        id: "custom-gemini",
        protocol: "gemini",
      },
    });
    expect(providerForStatus(gemini)?.modelDiscovery?.format).toBe("google");
    expect(customProviderSupportsChat("gemini")).toBe(true);
    expect(availableModelGroups([gemini])[0].provider.name).toBe("Team gateway");
  });

  it("retains the last saved catalog after a refresh failure and removes duplicate model rows", () => {
    const [group] = availableModelGroups([
      modelAccount({
        modelCatalog: {
          state: "error",
          updatedAt: 123,
          error: "刷新失败",
          models: [
            { id: "chat-model", name: "Chat Model" },
            { id: "chat-model", name: "Duplicate" },
            { id: "", name: "Invalid" },
          ],
        },
      }),
    ]);
    expect(group.models.map((model) => model.id)).toEqual(["chat-model"]);
    expect(availableModelGroups([])).toEqual([]);
  });
});

describe("model provider credentials", () => {
  it("loads a valid catalog with labels for supported categories and local icons", () => {
    const t = i18n.getFixedT(defaultLocale);
    expect(
      Object.values(ProviderCategory).map((category) =>
        t(`settings.providers.categories.${category}`),
      ),
    ).toEqual(["合作伙伴", "供应商"]);
    expect(new Set(modelProviders.map(({ id }) => id)).size).toBe(modelProviders.length);
    for (const provider of modelProviders) {
      expect(provider.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(provider.name.trim()).not.toBe("");
      expect(provider.icon).toBeTruthy();
      expect(Object.values(ProviderCategory)).toContain(provider.category);
      expect(provider.modelDiscovery).not.toBeNull();
      for (const endpoint of provider.endpoints) {
        expect(["openai", "anthropic", "gemini"]).toContain(endpoint.protocol);
        expect(() => new URL(endpoint.url)).not.toThrow();
      }
    }
    const ids = new Set(modelProviders.map(({ id }) => id));
    for (const id of [
      "meta",
      "kimi-code",
      "zai",
      "stepfun",
      "longcat",
      "baidu-qianfan",
      "huaweicloud",
      "qwen-token-plan",
      "bailian-token-plan",
      "alibaba-token-plan",
      "qwencloud-token-plan",
      "qwencloud",
      "volcengine",
      "xiaomi",
      "tencent-cloud",
      "ollama-cloud",
      "nous",
      "bedrock-mantle",
    ])
      expect(ids.has(id)).toBe(true);

    const anthropic = modelProviders.find((provider) => provider.id === "anthropic");
    expect(anthropic?.endpoints).toEqual([
      {
        name: "Anthropic",
        protocol: "anthropic",
        url: "https://api.anthropic.com",
      },
    ]);
  });
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isTauri).mockReturnValue(true);
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.mocked(isTauri).mockReturnValue(false);
    for (const account of await loadProviderStatuses()) await deleteProviderKey(account.id);
  });

  it("loads only configured statuses from native storage", async () => {
    const statuses = [
      {
        id: "account-1",
        providerId: "deepseek",
        accountName: "个人",
        configured: true,
        enabled: true,
        maskedKey: "••••1234",
      },
    ];
    vi.mocked(invoke).mockResolvedValueOnce(statuses);
    expect(await loadProviderStatuses()).toEqual(statuses);
    expect(invoke).toHaveBeenCalledWith("load_model_provider_statuses");
  });

  it("saves a trimmed key to its provider and deletes only that provider", async () => {
    await saveProviderKey("anthropic", " test-placeholder ");
    expect(invoke).toHaveBeenLastCalledWith("save_model_provider_key", {
      providerId: "anthropic",
      apiKey: "test-placeholder",
      accountId: null,
      accountName: "",
    });
    await deleteProviderKey("deepseek");
    expect(invoke).toHaveBeenLastCalledWith("delete_model_provider_key", {
      accountId: "deepseek",
    });
  });

  it.each(["", "  ", "test key", "test\nkey", "a".repeat(2049)])(
    "rejects invalid credentials before writing: %j",
    async (key) => {
      await expect(saveProviderKey("deepseek", key)).rejects.toThrow();
      expect(invoke).not.toHaveBeenCalled();
    },
  );

  it("propagates native save and removal errors", async () => {
    vi.mocked(invoke).mockRejectedValueOnce("存储已锁定");
    await expect(saveProviderKey("deepseek", "test-placeholder")).rejects.toBe("存储已锁定");
    vi.mocked(invoke).mockRejectedValueOnce("存储已锁定");
    await expect(deleteProviderKey("deepseek")).rejects.toBe("存储已锁定");
  });

  it("previews configuration without network calls or persisting keys in web storage", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const forbidden = vi.fn(() => {
      throw new Error("must not be called");
    });
    vi.stubGlobal("fetch", forbidden);
    vi.stubGlobal("localStorage", { setItem: forbidden });
    vi.stubGlobal("sessionStorage", { setItem: forbidden });
    const first = await saveProviderKey("deepseek", "test-placeholder", "个人");
    const second = await saveProviderKey("deepseek", "test-second-5678", "工作");
    expect(first.id).not.toBe(second.id);
    const statuses = await loadProviderStatuses();
    expect(statuses).toHaveLength(2);
    expect(JSON.stringify(statuses)).not.toContain("test-placeholder");
    expect(
      addedProviders(statuses).map(({ id, providerId, name }) => ({ id, providerId, name })),
    ).toEqual([first, second].map(({ id }) => ({ id, providerId: "deepseek", name: "DeepSeek" })));
    await setProviderEnabled(first.id, false);
    const replacement = await saveProviderKey("deepseek", "new-placeholder-1234", "个人", first.id);
    expect(replacement.enabled).toBe(false);
    expect(replacement.maskedKey).toBe("••••1234");
    expect(replacement.modelCatalog.state).toBe("preview");
    const renamed = await saveProviderKey("deepseek", "", "新备注", first.id);
    expect(renamed.accountName).toBe("新备注");
    expect(renamed.maskedKey).toBe("••••1234");
    await deleteProviderKey(first.id);
    expect(await loadProviderStatuses()).toEqual([second]);
    expect(invoke).not.toHaveBeenCalled();
    expect(forbidden).not.toHaveBeenCalled();
  });

  it("does not expose short keys and excludes removed providers", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const status = await saveProviderKey("openai", "12345678");
    expect(status.maskedKey).toBe("••••••••");
    expect(status.modelCatalog.models).toEqual([]);
    expect(status.modelCatalog.state).toBe("preview");
    expect(await refreshProviderModels(status.id)).toEqual(status);
    await deleteProviderKey(status.id);
    expect(addedProviders(await loadProviderStatuses())).toEqual([]);
    await expect(setProviderEnabled(status.id, true)).rejects.toThrow("账号配置不存在");
  });

  it("retains custom provider settings when its account details change in preview", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const custom = await saveCustomProvider({
      providerName: "Team gateway",
      accountName: "Work",
      protocol: "openai-chat",
      baseUrl: "https://models.example.com/v1",
      apiKey: "custom-secret",
    });
    const updated = await saveProviderKey(
      custom.providerId,
      "",
      "Renamed",
      custom.id,
      custom.customProvider,
    );
    expect(updated.accountName).toBe("Renamed");
    expect(updated.customProvider).toEqual(custom.customProvider);
    expect(providerForStatus(updated)?.name).toBe("Team gateway");
    expect(addedProviders(await loadProviderStatuses())).toHaveLength(1);
  });

  it("routes edits to the selected account and supports keeping its current key", async () => {
    await saveProviderKey("deepseek", "", "工作账号", "account-2");
    expect(invoke).toHaveBeenCalledWith("save_model_provider_key", {
      providerId: "deepseek",
      accountId: "account-2",
      accountName: "工作账号",
      apiKey: null,
    });
  });

  it("sends normalized custom provider settings to native storage", async () => {
    const result = { id: "custom-account", configured: true };
    vi.mocked(invoke).mockResolvedValueOnce(result);
    await expect(
      saveCustomProvider({
        providerName: " Team gateway ",
        accountName: " Work ",
        protocol: "openai-chat",
        baseUrl: " https://models.example.com/v1/ ",
        apiKey: " custom-secret ",
      }),
    ).resolves.toBe(result);
    expect(invoke).toHaveBeenCalledWith("save_custom_model_provider", {
      providerName: "Team gateway",
      accountName: "Work",
      protocol: "openai-chat",
      baseUrl: "https://models.example.com/v1",
      apiKey: "custom-secret",
      accountId: null,
    });
  });

  it("rejects editing an account through the wrong provider", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const first = await saveProviderKey("deepseek", "test-first");
    await expect(saveProviderKey("openai", "test-second", "", first.id)).rejects.toThrow(
      "账号配置不存在",
    );
    expect(await loadProviderStatuses()).toEqual([first]);
  });

  it("refreshes only the requested account through the native models command", async () => {
    const result = {
      id: "account-2",
      modelCatalog: {
        models: [{ id: "model-a", name: "Model A" }],
        state: "ready",
        updatedAt: 123,
        error: null,
      },
    };
    vi.mocked(invoke).mockResolvedValueOnce(result);
    expect(await refreshProviderModels("account-2")).toEqual(result);
    expect(invoke).toHaveBeenCalledWith("refresh_model_provider_models", {
      accountId: "account-2",
    });
  });
  it("previews built-in provider models with the current key before saving", async () => {
    const models = [{ id: "model-a", name: "Model A" }];
    vi.mocked(invoke).mockResolvedValueOnce(models);
    expect(await previewProviderModels("deepseek", " test-placeholder ")).toEqual(models);
    expect(invoke).toHaveBeenCalledWith("preview_model_provider_models", {
      providerId: "deepseek",
      apiKey: "test-placeholder",
    });
  });
  it("normalizes and previews custom provider models by protocol", async () => {
    const models = [{ id: "claude-sonnet", name: "Claude Sonnet" }];
    vi.mocked(invoke).mockResolvedValueOnce(models);
    expect(
      await previewCustomProviderModels({
        protocol: "anthropic",
        baseUrl: " https://ai.example.com/v1/ ",
        apiKey: " test-placeholder ",
      }),
    ).toEqual(models);
    expect(invoke).toHaveBeenCalledWith("preview_custom_model_provider_models", {
      protocol: "anthropic",
      baseUrl: "https://ai.example.com/v1",
      apiKey: "test-placeholder",
    });
  });
  it("validates previews before invoking the native command", async () => {
    await expect(previewProviderModels("unknown", "test-placeholder")).rejects.toThrow();
    await expect(previewProviderModels("deepseek", "bad key")).rejects.toThrow();
    await expect(
      previewCustomProviderModels({
        protocol: "gemini",
        baseUrl: "http://example.com/v1",
        apiKey: "test-placeholder",
      }),
    ).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });
  it("distinguishes an empty fetched list from an unfetched or failed list", () => {
    const empty = { models: [], updatedAt: null, error: null };
    const t = i18n.getFixedT(defaultLocale);
    expect(modelCatalogSummary({ ...empty, state: "notLoaded" }, t)).toBe("尚未获取模型");
    expect(modelCatalogSummary({ ...empty, state: "ready", updatedAt: 123 }, t)).toBe("0 个模型");
    expect(modelCatalogSummary({ ...empty, state: "error" }, t)).toBe("模型列表获取失败");
    expect(modelCatalogSummary({ ...empty, state: "error", updatedAt: 123 }, t)).toBe(
      "0 个模型 · 更新失败",
    );
    const en = i18n.getFixedT("en");
    const model = { id: "test", name: "Test" };
    expect(
      modelCatalogSummary({ ...empty, models: [model], state: "ready", updatedAt: 123 }, en),
    ).toBe("1 model");
    expect(modelCatalogSummary({ ...empty, state: "error", updatedAt: 123 }, en)).toBe(
      "0 models · Refresh failed",
    );
  });

  it("persists enabled preference without sending a model request", async () => {
    await setProviderEnabled("deepseek", false);
    expect(invoke).toHaveBeenCalledWith("set_model_provider_enabled", {
      accountId: "deepseek",
      enabled: false,
    });
    vi.mocked(invoke).mockRejectedValueOnce("保存失败");
    await expect(setProviderEnabled("deepseek", true)).rejects.toBe("保存失败");
  });
});
