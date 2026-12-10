use crate::provider_models::{
    DiscoveryError, ModelCatalog, ModelDiscovery, ModelFormat, ModelSyncState, ProviderModel,
    fetch_models, is_supported_api_url,
};
use keyring::{Entry, Error};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::Path,
    sync::{Mutex, OnceLock},
};
use tauri::Manager;

const SERVICE: &str = "com.jiangjunchen.rawer.model-providers";
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum ProviderCategory {
    Partner,
    Provider,
}
#[derive(Deserialize)]
struct ProviderDefinition {
    id: String,
    #[serde(rename = "category")]
    _category: ProviderCategory,
    #[serde(rename = "modelDiscovery")]
    model_discovery: Option<ModelDiscovery>,
    #[serde(default)]
    endpoints: Vec<ProviderEndpoint>,
}
#[derive(Deserialize)]
struct ProviderEndpoint {
    name: String,
    protocol: ProviderEndpointProtocol,
    url: String,
}
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum ProviderEndpointProtocol {
    Openai,
    Anthropic,
    Gemini,
}
impl ProviderEndpointProtocol {
    fn agent_protocol(self) -> Option<crate::agent::protocol::AgentApiProtocol> {
        match self {
            Self::Openai => Some(crate::agent::protocol::AgentApiProtocol::OpenaiChat),
            Self::Anthropic => Some(crate::agent::protocol::AgentApiProtocol::Anthropic),
            Self::Gemini => Some(crate::agent::protocol::AgentApiProtocol::Gemini),
        }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum CustomProviderProtocol {
    OpenaiChat,
    OpenaiResponses,
    Anthropic,
    Gemini,
}
impl Default for CustomProviderProtocol {
    fn default() -> Self {
        Self::OpenaiChat
    }
}
impl CustomProviderProtocol {
    fn model_format(&self) -> ModelFormat {
        match self {
            Self::OpenaiChat | Self::OpenaiResponses => ModelFormat::Openai,
            Self::Anthropic => ModelFormat::Anthropic,
            Self::Gemini => ModelFormat::Google,
        }
    }
    fn agent_protocol(&self) -> Option<crate::agent::protocol::AgentApiProtocol> {
        match self {
            Self::OpenaiChat => Some(crate::agent::protocol::AgentApiProtocol::OpenaiChat),
            Self::OpenaiResponses => {
                Some(crate::agent::protocol::AgentApiProtocol::OpenaiResponses)
            }
            Self::Anthropic => Some(crate::agent::protocol::AgentApiProtocol::Anthropic),
            Self::Gemini => Some(crate::agent::protocol::AgentApiProtocol::Gemini),
        }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct CustomProviderDefinition {
    id: String,
    name: String,
    #[serde(default)]
    protocol: CustomProviderProtocol,
    base_url: String,
    #[serde(default)]
    model_discovery_url: Option<String>,
}
fn providers() -> &'static [ProviderDefinition] {
    static CATALOG: OnceLock<Vec<ProviderDefinition>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/features/settings/providers.json"))
            .expect("invalid bundled provider catalog")
    })
}
fn provider_definition(id: &str) -> Result<&'static ProviderDefinition, String> {
    providers()
        .iter()
        .find(|provider| provider.id == id)
        .ok_or_else(|| "不支持的模型厂商".into())
}
fn validate_provider(id: &str) -> Result<(), String> {
    provider_definition(id).map(|_| ())
}
fn builtin_model_discovery(provider_id: &str) -> Result<ModelDiscovery, String> {
    provider_definition(provider_id)?
        .model_discovery
        .clone()
        .ok_or_else(|| "此供应商暂未接入模型列表查询".into())
}
fn normalize_custom_url(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() {
        return Err("请输入 Base URL".into());
    }
    let url = reqwest::Url::parse(value).map_err(|_| "请输入有效的供应商地址".to_string())?;
    if !is_supported_api_url(&url) {
        return Err("请输入有效的供应商地址".into());
    }
    Ok(value.trim_end_matches('/').to_owned())
}
fn model_discovery_url(base_url: &str) -> String {
    if base_url.ends_with("/models") {
        base_url.to_owned()
    } else {
        format!("{base_url}/models")
    }
}
fn custom_model_discovery(
    protocol: CustomProviderProtocol,
    base_url: &str,
) -> Result<ModelDiscovery, String> {
    let base_url = normalize_custom_url(base_url)?;
    Ok(ModelDiscovery {
        url: model_discovery_url(&base_url),
        format: protocol.model_format(),
    })
}
fn normalize_custom_provider(
    id: Option<String>,
    name: &str,
    protocol: CustomProviderProtocol,
    base_url: &str,
) -> Result<CustomProviderDefinition, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("请输入供应商名称".into());
    }
    if name.chars().count() > 80 {
        return Err("供应商名称不能超过 80 个字符".into());
    }
    let id = id.unwrap_or_else(|| format!("custom-{}", uuid::Uuid::new_v4().simple()));
    let suffix = id.strip_prefix("custom-").ok_or("自定义供应商标识无效")?;
    if suffix.is_empty() || uuid::Uuid::parse_str(suffix).is_err() {
        return Err("自定义供应商标识无效".into());
    }
    if providers().iter().any(|provider| provider.id == id) {
        return Err("自定义供应商标识与内置供应商冲突".into());
    }
    let base_url = normalize_custom_url(base_url)?;
    Ok(CustomProviderDefinition {
        id,
        name: name.into(),
        protocol,
        model_discovery_url: Some(model_discovery_url(&base_url)),
        base_url,
    })
}
fn validate_custom_provider(provider: &CustomProviderDefinition) -> Result<(), String> {
    let normalized = normalize_custom_provider(
        Some(provider.id.clone()),
        &provider.name,
        provider.protocol.clone(),
        &provider.base_url,
    )?;
    if normalized.id != provider.id
        || normalized.name != provider.name
        || normalized.protocol != provider.protocol
        || normalized.base_url != provider.base_url
    {
        return Err("自定义供应商配置未规范化".into());
    }
    if let Some(url) = &provider.model_discovery_url {
        normalize_custom_url(url)?;
    }
    Ok(())
}
fn validate_account_provider(account: &ProviderAccount) -> Result<(), String> {
    match &account.custom_provider {
        Some(provider) if provider.id == account.provider_id => validate_custom_provider(provider),
        Some(_) => Err("自定义供应商标识不一致".into()),
        None => validate_provider(&account.provider_id),
    }
}
fn reset_account_catalog(account: &mut ProviderAccount) {
    account.model_catalog = ModelCatalog::default();
    account.model_sync_version = uuid::Uuid::new_v4().simple().to_string();
}
static CREDENTIAL_ACCESS: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ProviderAccount {
    id: String,
    provider_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    custom_provider: Option<CustomProviderDefinition>,
    account_name: String,
    enabled: bool,
    #[serde(default)]
    model_catalog: ModelCatalog,
    #[serde(default)]
    model_sync_version: String,
}
#[derive(Default, Deserialize, Serialize)]
struct Preferences {
    accounts: Vec<ProviderAccount>,
}
#[derive(Deserialize)]
#[serde(untagged)]
enum StoredPreferences {
    Accounts(Preferences),
    Legacy(BTreeMap<String, bool>),
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderStatus {
    id: String,
    provider_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    custom_provider: Option<CustomProviderDefinition>,
    account_name: String,
    configured: bool,
    enabled: bool,
    masked_key: Option<String>,
    model_catalog: ModelCatalog,
}
fn preferences_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|path| path.join("model-provider-preferences.json"))
        .map_err(|_| "无法访问供应商配置目录".into())
}
fn persist(path: &Path, preferences: &Preferences) -> Result<(), String> {
    crate::atomic_file::write_json(path, preferences).map_err(|_| "无法保存供应商账号配置".into())
}
fn mask_key(secret: &str) -> String {
    let chars: Vec<char> = secret.chars().collect();
    if chars.len() > 8 {
        format!(
            "••••{}",
            chars[chars.len() - 4..].iter().collect::<String>()
        )
    } else {
        "••••••••".into()
    }
}
fn status(account: &ProviderAccount, secret: Option<&str>) -> ProviderStatus {
    let masked_key = secret.filter(|key| !key.is_empty()).map(mask_key);
    ProviderStatus {
        id: account.id.clone(),
        provider_id: account.provider_id.clone(),
        custom_provider: account.custom_provider.clone(),
        account_name: account.account_name.clone(),
        configured: masked_key.is_some(),
        enabled: account.enabled,
        masked_key,
        model_catalog: account.model_catalog.clone(),
    }
}
fn entry(id: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, id).map_err(|_| "无法访问系统凭据存储".into())
}
fn read(entry: &Entry) -> Result<Option<String>, String> {
    match entry.get_password() {
        Ok(secret) if !secret.is_empty() => Ok(Some(secret)),
        Ok(_) | Err(Error::NoEntry) => Ok(None),
        Err(_) => Err("无法读取系统凭据存储，请解锁后重试".into()),
    }
}
fn validate_key(api_key: &str) -> Result<&str, String> {
    let api_key = api_key.trim();
    if api_key.is_empty() || api_key.len() > 2048 || api_key.chars().any(char::is_whitespace) {
        return Err("请输入有效的 API Key（不包含空白字符，最多 2048 字节）".into());
    }
    Ok(api_key)
}
fn save(entry: &Entry, api_key: &str) -> Result<(), String> {
    entry
        .set_password(validate_key(api_key)?)
        .map_err(|_| "无法保存 API Key，请检查系统凭据存储的访问权限".into())
}
fn remove(entry: &Entry) -> Result<(), String> {
    match entry.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(_) => Err("无法移除 API Key，请检查系统凭据存储的访问权限".into()),
    }
}
trait Credentials {
    fn read(&self, id: &str) -> Result<Option<String>, String>;
    fn save(&self, id: &str, secret: &str) -> Result<(), String>;
    fn remove(&self, id: &str) -> Result<(), String>;
}
struct SystemCredentials;
impl Credentials for SystemCredentials {
    fn read(&self, id: &str) -> Result<Option<String>, String> {
        read(&entry(id)?)
    }
    fn save(&self, id: &str, secret: &str) -> Result<(), String> {
        save(&entry(id)?, secret)
    }
    fn remove(&self, id: &str) -> Result<(), String> {
        remove(&entry(id)?)
    }
}
fn read_preferences(path: &Path) -> Result<StoredPreferences, String> {
    let stored = match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| "供应商账号配置格式无效")?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            StoredPreferences::Legacy(BTreeMap::new())
        }
        Err(_) => return Err("无法读取供应商账号配置".into()),
    };
    if let StoredPreferences::Accounts(preferences) = &stored {
        let mut ids = std::collections::HashSet::new();
        for account in &preferences.accounts {
            validate_account_provider(account)?;
            if !ids.insert(&account.id)
                || (account.id != account.provider_id
                    && uuid::Uuid::parse_str(&account.id).is_err())
            {
                return Err("供应商账号标识无效".into());
            }
        }
    }
    Ok(stored)
}
fn load_preferences(path: &Path, store: &impl Credentials) -> Result<Preferences, String> {
    match read_preferences(path)? {
        StoredPreferences::Accounts(preferences) => Ok(preferences),
        StoredPreferences::Legacy(enabled) => {
            // Preserve old keyring entry names; migration never copies a secret to disk.
            let mut preferences = Preferences::default();
            for provider in providers() {
                if store.read(&provider.id)?.is_some() {
                    preferences.accounts.push(ProviderAccount {
                        id: provider.id.clone(),
                        provider_id: provider.id.clone(),
                        custom_provider: None,
                        account_name: String::new(),
                        enabled: enabled.get(&provider.id).copied().unwrap_or(true),
                        model_catalog: ModelCatalog::default(),
                        model_sync_version: String::new(),
                    });
                }
            }
            persist(path, &preferences)?;
            Ok(preferences)
        }
    }
}

fn agent_connection_config(
    provider: &ProviderDefinition,
) -> Result<(&str, crate::agent::protocol::AgentApiProtocol), String> {
    let endpoint = provider
        .endpoints
        .iter()
        .find(|endpoint| endpoint.protocol.agent_protocol().is_some())
        .ok_or("此模型厂商尚未配置可聊天的 OpenAI、Anthropic 或 Gemini 接口")?;
    let url = reqwest::Url::parse(&endpoint.url).map_err(|_| "模型厂商接口配置无效")?;
    if !is_supported_api_url(&url) {
        return Err("模型厂商接口配置无效".into());
    }
    let protocol = endpoint
        .protocol
        .agent_protocol()
        .expect("selected endpoint supports chat");
    Ok((endpoint.url.trim_end_matches('/'), protocol))
}
fn account_agent_connection_config(
    account: &ProviderAccount,
) -> Result<(String, crate::agent::protocol::AgentApiProtocol), String> {
    if let Some(provider) = &account.custom_provider {
        validate_custom_provider(provider)?;
        let protocol = provider
            .protocol
            .agent_protocol()
            .ok_or("此兼容接口目前仅支持获取模型列表，聊天调用尚未接入")?;
        return Ok((provider.base_url.clone(), protocol));
    }
    let provider = providers()
        .iter()
        .find(|provider| provider.id == account.provider_id)
        .ok_or("不支持的模型厂商，请重新选择")?;
    let (base_url, protocol) = agent_connection_config(provider)?;
    Ok((base_url.to_owned(), protocol))
}
fn account_model_discovery(account: &ProviderAccount) -> Result<Option<ModelDiscovery>, String> {
    if let Some(provider) = &account.custom_provider {
        validate_custom_provider(provider)?;
        return Ok(Some(ModelDiscovery {
            url: provider
                .model_discovery_url
                .clone()
                .unwrap_or_else(|| model_discovery_url(&provider.base_url)),
            format: provider.protocol.model_format(),
        }));
    }
    Ok(provider_definition(&account.provider_id)?
        .model_discovery
        .clone())
}

fn agent_model_priority(model: &ProviderModel) -> Option<u8> {
    let id = model.id.to_ascii_lowercase();
    // The saved catalog has no capability flags. Be conservative and ask for a
    // manual selection rather than guessing that an unknown model supports chat.
    if id.is_empty()
        || id.chars().any(char::is_whitespace)
        || [
            "embed",
            "rerank",
            "audio",
            "tts",
            "whisper",
            "image",
            "dall-e",
            "veo",
            "video",
            "music",
            "speech",
            "transcri",
            "moderation",
            "realtime",
        ]
        .iter()
        .any(|kind| id.contains(kind))
    {
        return None;
    }
    if id == "deepseek-chat" {
        return Some(0);
    }
    let reasoning = ["reason", "think", "deepseek-r1"]
        .iter()
        .any(|kind| id.contains(kind))
        || ["o1", "o3", "o4"]
            .iter()
            .any(|prefix| id == *prefix || id.starts_with(&format!("{prefix}-")));
    let chat = [
        "chat", "gpt", "claude", "gemini", "qwen", "moonshot", "kimi", "glm", "minimax", "llama",
        "mistral", "deepseek",
    ]
    .iter()
    .any(|family| id.contains(family));
    if reasoning {
        Some(2)
    } else if chat {
        Some(1)
    } else {
        None
    }
}

// Callers hold CREDENTIAL_ACCESS. This path deliberately avoids legacy keyring
// migration and model discovery: a send may read only the selected credential.
fn resolve_agent_model_from_preferences(
    path: &Path,
    store: &impl Credentials,
    selection: Option<&crate::agent::protocol::AgentModelSelection>,
) -> Result<
    (
        crate::agent::protocol::AgentModelSelection,
        crate::agent::protocol::AgentConnection,
    ),
    String,
> {
    let preferences = match read_preferences(path)? {
        StoredPreferences::Accounts(preferences) => preferences,
        StoredPreferences::Legacy(_) => {
            return Err(
                "请先打开模型设置，保存并启用账号、更新模型列表，再手动选择聊天模型".into(),
            );
        }
    };
    let (account, model) = match selection {
        Some(selection) => {
            let account = preferences
                .accounts
                .iter()
                .find(|account| account.id == selection.account_id)
                .ok_or("所选模型账号不存在，请在模型设置中重新选择")?;
            if account.provider_id != selection.provider_id {
                return Err("所选账号与模型厂商不匹配，请重新选择模型".into());
            }
            validate_account_provider(account)?;
            if !account.enabled {
                return Err("所选模型账号已停用，请在模型设置中启用或选择其他账号".into());
            }
            let model = account
                .model_catalog
                .models
                .iter()
                .find(|model| model.id == selection.model_id)
                .ok_or("所选模型不在此账号已保存的模型列表中，请更新模型列表并重新选择")?;
            (account, model)
        }
        None => preferences
            .accounts
            .iter()
            .filter(|account| account.enabled)
            .filter(|account| account_agent_connection_config(account).is_ok())
            .flat_map(|account| {
                account
                    .model_catalog
                    .models
                    .iter()
                    .filter_map(move |model| {
                        agent_model_priority(model).map(|priority| (priority, account, model))
                    })
            })
            .min_by_key(|(priority, _, _)| *priority)
            .map(|(_, account, model)| (account, model))
            .ok_or(
                "无法自动选择聊天模型，请在模型设置中启用账号、更新模型列表并手动选择聊天模型",
            )?,
    };
    let (base_url, protocol) = account_agent_connection_config(account)?;
    let api_key = store
        .read(&account.id)
        .map_err(|_| "无法读取所选账号的 API Key，请解锁系统凭据存储后重试")?
        .filter(|key| !key.trim().is_empty())
        .ok_or("所选账号没有 API Key，请在模型设置中重新保存或手动选择其他账号")?;
    Ok((
        crate::agent::protocol::AgentModelSelection {
            provider_id: account.provider_id.clone(),
            account_id: account.id.clone(),
            model_id: model.id.clone(),
        },
        crate::agent::protocol::AgentConnection {
            api_key,
            base_url,
            protocol,
        },
    ))
}

pub(crate) fn resolve_agent_model(
    app: &tauri::AppHandle,
    selection: Option<&crate::agent::protocol::AgentModelSelection>,
) -> Result<
    (
        crate::agent::protocol::AgentModelSelection,
        crate::agent::protocol::AgentConnection,
    ),
    String,
> {
    let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
    resolve_agent_model_from_preferences(&preferences_path(app)?, &SystemCredentials, selection)
}

fn load_statuses(path: &Path, store: &impl Credentials) -> Result<Vec<ProviderStatus>, String> {
    load_preferences(path, store)?
        .accounts
        .iter()
        .map(|account| Ok(status(account, store.read(&account.id)?.as_deref())))
        .collect()
}
fn restore(store: &impl Credentials, id: &str, previous: Option<&str>) -> Result<(), String> {
    match previous {
        Some(secret) => store.save(id, secret),
        None => store.remove(id),
    }
}
fn save_account(
    path: &Path,
    store: &impl Credentials,
    provider_id: &str,
    account_id: Option<&str>,
    account_name: &str,
    api_key: Option<&str>,
) -> Result<ProviderStatus, String> {
    let name = account_name.trim();
    if name.chars().count() > 80 {
        return Err("账号备注不能超过 80 个字符".into());
    }
    let key = api_key.map(validate_key).transpose()?;
    if account_id.is_none() && key.is_none() {
        return Err("请输入 API Key".into());
    }
    let mut preferences = load_preferences(path, store)?;
    let mut account = match account_id {
        Some(id) => preferences
            .accounts
            .iter()
            .find(|account| account.id == id && account.provider_id == provider_id)
            .cloned()
            .ok_or("账号配置不存在")?,
        None => {
            validate_provider(provider_id)?;
            ProviderAccount {
                id: uuid::Uuid::new_v4().simple().to_string(),
                provider_id: provider_id.into(),
                custom_provider: None,
                account_name: String::new(),
                enabled: true,
                model_catalog: ModelCatalog::default(),
                model_sync_version: String::new(),
            }
        }
    };
    validate_account_provider(&account)?;
    let previous = store.read(&account.id)?;
    let secret = key.or(previous.as_deref()).ok_or("请输入 API Key")?;
    account.account_name = name.into();
    if key.is_some() {
        reset_account_catalog(&mut account);
    }
    if let Some(existing) = preferences
        .accounts
        .iter_mut()
        .find(|item| item.id == account.id)
    {
        *existing = account.clone();
    } else {
        preferences.accounts.push(account.clone());
    }
    if key.is_some() {
        store.save(&account.id, secret)?;
    }
    if let Err(error) = persist(path, &preferences) {
        if key.is_some() {
            restore(store, &account.id, previous.as_deref())
                .map_err(|_| "保存配置失败，且无法恢复原凭据，请重新检查此账号")?;
        }
        return Err(error);
    }
    Ok(status(&account, Some(secret)))
}
fn save_custom_account(
    path: &Path,
    store: &impl Credentials,
    account_id: Option<&str>,
    provider_name: &str,
    protocol: CustomProviderProtocol,
    base_url: &str,
    account_name: &str,
    api_key: Option<&str>,
) -> Result<ProviderStatus, String> {
    let name = account_name.trim();
    if name.chars().count() > 80 {
        return Err("账号备注不能超过 80 个字符".into());
    }
    let key = api_key.map(validate_key).transpose()?;
    if account_id.is_none() && key.is_none() {
        return Err("请输入 API Key".into());
    }
    let pending_provider = if account_id.is_none() {
        Some(normalize_custom_provider(
            None,
            provider_name,
            protocol.clone(),
            base_url,
        )?)
    } else {
        None
    };
    let mut preferences = load_preferences(path, store)?;
    let existing = account_id
        .map(|id| {
            preferences
                .accounts
                .iter()
                .find(|account| account.id == id)
                .cloned()
                .ok_or("账号配置不存在")
        })
        .transpose()?;
    if existing
        .as_ref()
        .is_some_and(|account| account.custom_provider.is_none())
    {
        return Err("内置供应商不能使用自定义供应商配置".into());
    }
    let custom_provider = match pending_provider {
        Some(provider) => provider,
        None => normalize_custom_provider(
            existing
                .as_ref()
                .and_then(|account| account.custom_provider.as_ref())
                .map(|provider| provider.id.clone()),
            provider_name,
            protocol,
            base_url,
        )?,
    };
    let mut account = existing.unwrap_or_else(|| ProviderAccount {
        id: uuid::Uuid::new_v4().simple().to_string(),
        provider_id: custom_provider.id.clone(),
        custom_provider: Some(custom_provider.clone()),
        account_name: String::new(),
        enabled: true,
        model_catalog: ModelCatalog::default(),
        model_sync_version: String::new(),
    });
    let previous = store.read(&account.id)?;
    let secret = key.or(previous.as_deref()).ok_or("请输入 API Key")?;
    account.provider_id = custom_provider.id.clone();
    account.custom_provider = Some(custom_provider);
    account.account_name = name.into();
    reset_account_catalog(&mut account);
    if let Some(stored) = preferences
        .accounts
        .iter_mut()
        .find(|item| item.id == account.id)
    {
        *stored = account.clone();
    } else {
        preferences.accounts.push(account.clone());
    }
    if key.is_some() {
        store.save(&account.id, secret)?;
    }
    if let Err(error) = persist(path, &preferences) {
        if key.is_some() {
            restore(store, &account.id, previous.as_deref())
                .map_err(|_| "保存配置失败，且无法恢复原凭据，请重新检查此账号")?;
        }
        return Err(error);
    }
    Ok(status(&account, Some(secret)))
}
fn set_enabled(
    path: &Path,
    store: &impl Credentials,
    account_id: &str,
    enabled: bool,
) -> Result<(), String> {
    let mut preferences = load_preferences(path, store)?;
    let account = preferences
        .accounts
        .iter_mut()
        .find(|account| account.id == account_id)
        .ok_or("账号配置不存在")?;
    if store.read(account_id)?.is_none() {
        return Err("请先保存此账号的 API Key".into());
    }
    account.enabled = enabled;
    persist(path, &preferences)
}
fn delete_account(path: &Path, store: &impl Credentials, account_id: &str) -> Result<(), String> {
    let mut preferences = load_preferences(path, store)?;
    if !preferences
        .accounts
        .iter()
        .any(|account| account.id == account_id)
    {
        return Err("账号配置不存在".into());
    }
    let previous = store.read(account_id)?;
    store.remove(account_id)?;
    preferences
        .accounts
        .retain(|account| account.id != account_id);
    if let Err(error) = persist(path, &preferences) {
        restore(store, account_id, previous.as_deref())
            .map_err(|_| "移除配置失败，且无法恢复原凭据，请重新检查此账号")?;
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
pub async fn load_model_provider_statuses(
    app: tauri::AppHandle,
) -> Result<Vec<ProviderStatus>, String> {
    let path = preferences_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
        load_statuses(&path, &SystemCredentials)
    })
    .await
    .map_err(|_| "读取模型配置失败".to_string())?
}
#[tauri::command]
pub async fn preview_model_provider_models(
    provider_id: String,
    api_key: String,
) -> Result<Vec<ProviderModel>, String> {
    let config = builtin_model_discovery(&provider_id)?;
    let secret = validate_key(&api_key)?.to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        fetch_models(Some(&config), &secret).map_err(|error| error.message().to_owned())
    })
    .await
    .map_err(|_| "获取模型列表失败".to_string())?
}
#[tauri::command]
pub async fn preview_custom_model_provider_models(
    protocol: CustomProviderProtocol,
    base_url: String,
    api_key: String,
) -> Result<Vec<ProviderModel>, String> {
    let config = custom_model_discovery(protocol, &base_url)?;
    let secret = validate_key(&api_key)?.to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        fetch_models(Some(&config), &secret).map_err(|error| error.message().to_owned())
    })
    .await
    .map_err(|_| "获取模型列表失败".to_string())?
}
#[tauri::command]
pub async fn save_model_provider_key(
    app: tauri::AppHandle,
    provider_id: String,
    account_id: Option<String>,
    account_name: String,
    api_key: Option<String>,
) -> Result<ProviderStatus, String> {
    let path = preferences_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut saved = {
            let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
            save_account(
                &path,
                &SystemCredentials,
                &provider_id,
                account_id.as_deref(),
                &account_name,
                api_key.as_deref(),
            )?
        };
        if api_key.is_some() {
            match refresh_models(&path, &saved.id) {
                Ok(updated) => saved = updated,
                Err(_) => {
                    // Credentials are already committed. Never report a failed add that would duplicate the account on retry.
                    saved.model_catalog.state = ModelSyncState::Error;
                    saved.model_catalog.error =
                        Some("账号已保存，但模型列表更新失败，请在详情中重试".into());
                }
            }
        }
        Ok(saved)
    })
    .await
    .map_err(|_| "保存模型配置失败".to_string())?
}
#[tauri::command]
pub async fn save_custom_model_provider(
    app: tauri::AppHandle,
    provider_name: String,
    account_id: Option<String>,
    account_name: String,
    protocol: CustomProviderProtocol,
    base_url: String,
    api_key: Option<String>,
) -> Result<ProviderStatus, String> {
    let path = preferences_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut saved = {
            let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
            save_custom_account(
                &path,
                &SystemCredentials,
                account_id.as_deref(),
                &provider_name,
                protocol,
                &base_url,
                &account_name,
                api_key.as_deref(),
            )?
        };
        match refresh_models(&path, &saved.id) {
            Ok(updated) => saved = updated,
            Err(_) => {
                // The definition and credential are committed. Report a usable
                // account and let the user retry discovery from its details.
                saved.model_catalog.state = ModelSyncState::Error;
                saved.model_catalog.error =
                    Some("账号已保存，但模型列表更新失败，请在详情中重试".into());
            }
        }
        Ok(saved)
    })
    .await
    .map_err(|_| "保存自定义供应商失败".to_string())?
}
#[tauri::command]
pub async fn set_model_provider_enabled(
    app: tauri::AppHandle,
    account_id: String,
    enabled: bool,
) -> Result<(), String> {
    let path = preferences_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
        set_enabled(&path, &SystemCredentials, &account_id, enabled)
    })
    .await
    .map_err(|_| "更新供应商配置失败".to_string())?
}
#[tauri::command]
pub async fn delete_model_provider_key(
    app: tauri::AppHandle,
    account_id: String,
) -> Result<(), String> {
    let path = preferences_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
        delete_account(&path, &SystemCredentials, &account_id)
    })
    .await
    .map_err(|_| "移除模型配置失败".to_string())?
}
struct ModelRefresh {
    account_id: String,
    version: String,
    config: Option<ModelDiscovery>,
    secret: String,
}
fn begin_refresh(
    path: &Path,
    store: &impl Credentials,
    account_id: &str,
) -> Result<ModelRefresh, String> {
    let mut preferences = load_preferences(path, store)?;
    let account = preferences
        .accounts
        .iter_mut()
        .find(|item| item.id == account_id)
        .ok_or("账号配置不存在")?;
    let secret = store.read(account_id)?.ok_or("请先保存此账号的 API Key")?;
    let config = account_model_discovery(account)?;
    account.model_sync_version = uuid::Uuid::new_v4().simple().to_string();
    let ticket = ModelRefresh {
        account_id: account.id.clone(),
        version: account.model_sync_version.clone(),
        config,
        secret,
    };
    persist(path, &preferences)?;
    Ok(ticket)
}
fn complete_refresh(
    path: &Path,
    store: &impl Credentials,
    ticket: &ModelRefresh,
    result: Result<Vec<ProviderModel>, DiscoveryError>,
) -> Result<ProviderStatus, String> {
    let mut preferences = load_preferences(path, store)?;
    let account = preferences
        .accounts
        .iter_mut()
        .find(|item| item.id == ticket.account_id)
        .ok_or("账号配置不存在")?;
    let secret = store.read(&account.id)?;
    if account.model_sync_version != ticket.version {
        return Ok(status(account, secret.as_deref()));
    }
    account.model_catalog.apply(result);
    let updated = status(account, secret.as_deref());
    persist(path, &preferences)?;
    Ok(updated)
}
fn refresh_models(path: &Path, account_id: &str) -> Result<ProviderStatus, String> {
    let ticket = {
        let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
        begin_refresh(path, &SystemCredentials, account_id)?
    };
    // Do not hold the credential lock during network I/O. The version rejects results from replaced keys or older refreshes.
    let result = fetch_models(ticket.config.as_ref(), &ticket.secret);
    let _guard = CREDENTIAL_ACCESS.lock().map_err(|_| "凭据存储暂时不可用")?;
    complete_refresh(path, &SystemCredentials, &ticket, result)
}
#[tauri::command]
pub async fn refresh_model_provider_models(
    app: tauri::AppHandle,
    account_id: String,
) -> Result<ProviderStatus, String> {
    let path = preferences_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || refresh_models(&path, &account_id))
        .await
        .map_err(|_| "更新模型列表失败".to_string())?
}
#[cfg(test)]
mod tests {
    use super::*;
    use keyring::mock::MockCredential;

    #[derive(Default)]
    struct ResolutionCredentials {
        values: BTreeMap<String, String>,
        reads: std::cell::RefCell<Vec<String>>,
        fail_read: bool,
    }
    impl Credentials for ResolutionCredentials {
        fn read(&self, id: &str) -> Result<Option<String>, String> {
            self.reads.borrow_mut().push(id.into());
            if self.fail_read {
                return Err("keyring error containing test-private-secret".into());
            }
            Ok(self.values.get(id).cloned())
        }
        fn save(&self, _: &str, _: &str) -> Result<(), String> {
            panic!("resolution must never write credentials")
        }
        fn remove(&self, _: &str) -> Result<(), String> {
            panic!("resolution must never remove credentials")
        }
    }
    fn resolution_account(provider: &str, models: &[&str]) -> ProviderAccount {
        ProviderAccount {
            id: uuid::Uuid::new_v4().simple().to_string(),
            provider_id: provider.into(),
            custom_provider: None,
            account_name: String::new(),
            enabled: true,
            model_catalog: ModelCatalog {
                models: models
                    .iter()
                    .map(|id| ProviderModel {
                        id: (*id).into(),
                        name: (*id).into(),
                        created_at: None,
                    })
                    .collect(),
                state: ModelSyncState::Ready,
                ..ModelCatalog::default()
            },
            model_sync_version: String::new(),
        }
    }
    fn resolution_selection(
        account: &ProviderAccount,
    ) -> crate::agent::protocol::AgentModelSelection {
        crate::agent::protocol::AgentModelSelection {
            provider_id: account.provider_id.clone(),
            account_id: account.id.clone(),
            model_id: account.model_catalog.models[0].id.clone(),
        }
    }

    #[test]
    fn agent_resolution_routes_only_the_selected_account_key_to_each_catalog_endpoint() {
        let path = test_path();
        for (provider, base_url, protocol) in [
            (
                "deepseek",
                "https://api.deepseek.com/v1",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
            (
                "openai",
                "https://api.openai.com/v1",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
            (
                "anthropic",
                "https://api.anthropic.com",
                crate::agent::protocol::AgentApiProtocol::Anthropic,
            ),
            (
                "google",
                "https://generativelanguage.googleapis.com/v1beta",
                crate::agent::protocol::AgentApiProtocol::Gemini,
            ),
            (
                "qwen",
                "https://dashscope.aliyuncs.com/compatible-mode/v1",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
            (
                "moonshot",
                "https://api.moonshot.cn/v1",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
            (
                "zhipu",
                "https://open.bigmodel.cn/api/paas/v4",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
            (
                "minimax",
                "https://api.minimax.io/v1",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
        ] {
            let other = resolution_account(provider, &["chat-a"]);
            let mut chosen = resolution_account(provider, &["chat-b"]);
            // A failed refresh retains a usable saved list; sending never refreshes it.
            chosen.model_catalog.state = ModelSyncState::Error;
            let selection = resolution_selection(&chosen);
            let store = ResolutionCredentials {
                values: BTreeMap::from([
                    (other.id.clone(), "test-other-secret".into()),
                    (chosen.id.clone(), "test-selected-secret".into()),
                ]),
                ..ResolutionCredentials::default()
            };
            persist(
                &path,
                &Preferences {
                    accounts: vec![other, chosen],
                },
            )
            .unwrap();
            let before = fs::read(&path).unwrap();
            let (resolved, connection) =
                resolve_agent_model_from_preferences(&path, &store, Some(&selection)).unwrap();
            assert_eq!(resolved.provider_id, provider);
            assert_eq!(resolved.account_id, selection.account_id);
            assert_eq!(resolved.model_id, "chat-b");
            assert_eq!(connection.base_url, base_url);
            assert_eq!(connection.api_key, "test-selected-secret");
            assert_eq!(connection.protocol, protocol);
            assert_eq!(*store.reads.borrow(), vec![selection.account_id]);
            assert_eq!(fs::read(&path).unwrap(), before);
            assert!(!serde_json::to_string(&resolved).unwrap().contains("secret"));
        }
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn agent_resolution_validates_enabled_account_provider_and_saved_model_before_key_access() {
        let path = test_path();
        let mut chosen = resolution_account("deepseek", &["deepseek-chat"]);
        let other = resolution_account("deepseek", &["other-accounts-model"]);
        let store = ResolutionCredentials::default();
        for (provider, account_id, model, enabled, message) in [
            (
                "deepseek",
                chosen.id.as_str(),
                "deepseek-chat",
                false,
                "已停用",
            ),
            (
                "openai",
                chosen.id.as_str(),
                "deepseek-chat",
                true,
                "不匹配",
            ),
            (
                "unknown",
                chosen.id.as_str(),
                "deepseek-chat",
                true,
                "不匹配",
            ),
            ("deepseek", "missing", "deepseek-chat", true, "不存在"),
            ("deepseek", chosen.id.as_str(), "invented", true, "已保存"),
            (
                "deepseek",
                chosen.id.as_str(),
                "other-accounts-model",
                true,
                "已保存",
            ),
            ("deepseek", chosen.id.as_str(), "", true, "已保存"),
        ] {
            let selection = crate::agent::protocol::AgentModelSelection {
                provider_id: provider.into(),
                account_id: account_id.into(),
                model_id: model.into(),
            };
            chosen.enabled = enabled;
            persist(
                &path,
                &Preferences {
                    accounts: vec![chosen.clone(), other.clone()],
                },
            )
            .unwrap();
            let error = resolve_agent_model_from_preferences(&path, &store, Some(&selection))
                .err()
                .expect("invalid selection must fail");
            assert!(error.contains(message), "{error}");
            assert!(store.reads.borrow().is_empty());
        }
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn agent_auto_prefers_deepseek_chat_without_reading_other_account_secrets() {
        let path = test_path();
        let mut disabled = resolution_account("deepseek", &["deepseek-chat"]);
        disabled.enabled = false;
        let nonchat = resolution_account("openai", &["text-embedding-3-small", "gpt-image-1"]);
        let fallback = resolution_account("openai", &["gpt-4o"]);
        let chosen = resolution_account("deepseek", &["deepseek-reasoner", "deepseek-chat"]);
        let store = ResolutionCredentials {
            values: BTreeMap::from([(chosen.id.clone(), "test-private-secret".into())]),
            ..ResolutionCredentials::default()
        };
        persist(
            &path,
            &Preferences {
                accounts: vec![disabled, nonchat, fallback, chosen.clone()],
            },
        )
        .unwrap();
        let (resolved, connection) =
            resolve_agent_model_from_preferences(&path, &store, None).unwrap();
        assert_eq!(resolved.account_id, chosen.id);
        assert_eq!(resolved.model_id, "deepseek-chat");
        assert_eq!(connection.api_key, "test-private-secret");
        assert_eq!(*store.reads.borrow(), vec![chosen.id]);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn agent_auto_prefers_normal_chat_over_reasoning_and_skips_specialized_models() {
        let path = test_path();
        let cases: &[(&str, &[&str], &str)] = &[
            (
                "openai",
                &["o3", "gpt-4o-audio-preview", "gpt-4o"],
                "gpt-4o",
            ),
            (
                "anthropic",
                &["claude-thinking", "claude-sonnet"],
                "claude-sonnet",
            ),
            (
                "google",
                &["gemini-embedding-001", "gemini-flash-image", "gemini-flash"],
                "gemini-flash",
            ),
            ("deepseek", &["deepseek-reasoner"], "deepseek-reasoner"),
        ];
        for (provider, models, expected) in cases {
            let chosen = resolution_account(provider, models);
            let store = ResolutionCredentials {
                values: BTreeMap::from([(chosen.id.clone(), "test-private-secret".into())]),
                ..ResolutionCredentials::default()
            };
            persist(
                &path,
                &Preferences {
                    accounts: vec![chosen],
                },
            )
            .unwrap();
            let (selection, _) = resolve_agent_model_from_preferences(&path, &store, None).unwrap();
            assert_eq!(selection.model_id, *expected);
            assert_eq!(store.reads.borrow().len(), 1);
        }
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn agent_auto_requires_manual_selection_for_empty_disabled_or_unsuitable_catalogs() {
        let path = test_path();
        let mut disabled = resolution_account("deepseek", &["deepseek-chat"]);
        disabled.enabled = false;
        let unsupported = resolution_account(
            "openai",
            &[
                "text-embedding-3-large",
                "whisper-1",
                "tts-1",
                "gpt-image-1",
                "gpt-4o-audio-preview",
                "gemini-live-audio",
                "veo-3",
                "imagen-4",
                "rerank-v3",
                "omni-moderation-latest",
                "unknown-model",
            ],
        );
        for accounts in [vec![], vec![disabled], vec![unsupported]] {
            let store = ResolutionCredentials::default();
            persist(&path, &Preferences { accounts }).unwrap();
            let error = resolve_agent_model_from_preferences(&path, &store, None)
                .err()
                .expect("automatic selection must fail");
            assert!(error.contains("手动选择"));
            assert!(store.reads.borrow().is_empty());
        }
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn agent_resolution_does_not_fall_back_or_leak_credential_errors() {
        let path = test_path();
        let chosen = resolution_account("deepseek", &["deepseek-chat"]);
        let fallback = resolution_account("openai", &["gpt-4o"]);
        let selection = resolution_selection(&chosen);
        persist(
            &path,
            &Preferences {
                accounts: vec![chosen.clone(), fallback.clone()],
            },
        )
        .unwrap();
        for value in [None, Some(""), Some("   ")] {
            let mut store = ResolutionCredentials::default();
            store
                .values
                .insert(fallback.id.clone(), "test-other-secret".into());
            if let Some(value) = value {
                store.values.insert(chosen.id.clone(), value.into());
            }
            for selected in [None, Some(&selection)] {
                store.reads.borrow_mut().clear();
                let error = resolve_agent_model_from_preferences(&path, &store, selected)
                    .err()
                    .expect("missing credential must fail");
                assert!(error.contains("API Key"));
                assert!(!error.contains("test-other-secret"));
                assert_eq!(*store.reads.borrow(), vec![chosen.id.clone()]);
            }
        }
        let store = ResolutionCredentials {
            fail_read: true,
            ..ResolutionCredentials::default()
        };
        let error = resolve_agent_model_from_preferences(&path, &store, Some(&selection))
            .err()
            .expect("credential read must fail");
        assert!(!error.contains("test-private-secret"));
        assert!(error.contains("解锁"));
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn agent_resolution_never_migrates_or_reads_unselected_legacy_credentials() {
        let path = test_path();
        let store = ResolutionCredentials::default();
        let error = resolve_agent_model_from_preferences(&path, &store, None)
            .err()
            .expect("missing preferences must fail");
        assert!(error.contains("模型设置"));
        assert!(!path.exists());
        crate::atomic_file::write_json(&path, &serde_json::json!({"deepseek": true})).unwrap();
        let before = fs::read(&path).unwrap();
        let error = resolve_agent_model_from_preferences(&path, &store, None)
            .err()
            .expect("legacy preferences must fail");
        assert!(error.contains("模型设置"));
        assert_eq!(fs::read(&path).unwrap(), before);
        assert!(store.reads.borrow().is_empty());
        fs::write(&path, "invalid").unwrap();
        assert!(resolve_agent_model_from_preferences(&path, &store, None).is_err());
        assert!(store.reads.borrow().is_empty());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn agent_connection_config_selects_the_first_chat_endpoint_with_an_explicit_protocol() {
        for (id, base_url, protocol) in [
            (
                "openai",
                "https://api.openai.com/v1",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
            (
                "google",
                "https://generativelanguage.googleapis.com/v1beta",
                crate::agent::protocol::AgentApiProtocol::Gemini,
            ),
            (
                "anthropic",
                "https://api.anthropic.com",
                crate::agent::protocol::AgentApiProtocol::Anthropic,
            ),
            (
                "deepseek",
                "https://api.deepseek.com/v1",
                crate::agent::protocol::AgentApiProtocol::OpenaiChat,
            ),
        ] {
            let provider = providers()
                .iter()
                .find(|provider| provider.id == id)
                .unwrap();
            assert_eq!(
                agent_connection_config(provider).unwrap(),
                (base_url, protocol)
            );
        }

        let gemini_only: ProviderDefinition = serde_json::from_value(serde_json::json!({
            "id": "gemini-only",
            "category": "provider",
            "endpoints": [{
                "name": "Gemini",
                "protocol": "gemini",
                "url": "https://generativelanguage.googleapis.com/v1beta"
            }]
        }))
        .unwrap();
        assert_eq!(
            agent_connection_config(&gemini_only).unwrap(),
            (
                "https://generativelanguage.googleapis.com/v1beta",
                crate::agent::protocol::AgentApiProtocol::Gemini
            )
        );
        assert_eq!(
            serde_json::to_string(&crate::agent::protocol::AgentApiProtocol::Gemini).unwrap(),
            "\"gemini\""
        );
    }

    #[test]
    fn agent_endpoints_reject_invalid_urls_and_unknown_protocols() {
        for (url, protocol) in [
            ("http://example.com/v1", "openai"),
            ("https://user:password@example.com/v1", "anthropic"),
            ("https://example.com/v1?api_key=secret", "openai"),
            ("https://example.com/v1#fragment", "anthropic"),
        ] {
            let provider: ProviderDefinition = serde_json::from_value(serde_json::json!({
                "id": "unsupported", "category": "provider",
                "endpoints": [{"name": "Endpoint", "protocol": protocol, "url": url}]
            }))
            .unwrap();
            assert!(agent_connection_config(&provider).is_err());
        }

        assert!(
            serde_json::from_value::<ProviderDefinition>(serde_json::json!({
                "id": "unsupported", "category": "provider",
                "endpoints": [{
                    "name": "OpenAI", "protocol": "unknown", "url": "https://example.com/v1"
                }]
            }))
            .is_err()
        );
    }

    #[test]
    fn shared_catalog_has_unique_ids_and_accepts_both_categories() {
        let catalog = providers();
        assert!(!catalog.is_empty());
        let ids: std::collections::HashSet<_> =
            catalog.iter().map(|provider| &provider.id).collect();
        assert_eq!(ids.len(), catalog.len());
        assert!(serde_json::from_str::<ProviderCategory>("\"partner\"").is_ok());
        assert!(serde_json::from_str::<ProviderCategory>("\"provider\"").is_ok());
        assert!(serde_json::from_str::<ProviderCategory>("\"unknown\"").is_err());
        for provider in catalog {
            for endpoint in &provider.endpoints {
                assert!(
                    is_supported_api_url(&reqwest::Url::parse(&endpoint.url).unwrap()),
                    "{} has an invalid {} endpoint",
                    provider.id,
                    endpoint.name
                );
            }
        }
        let anthropic = catalog
            .iter()
            .find(|provider| provider.id == "anthropic")
            .unwrap();
        assert_eq!(
            agent_connection_config(anthropic).unwrap(),
            (
                "https://api.anthropic.com",
                crate::agent::protocol::AgentApiProtocol::Anthropic
            )
        );
    }

    #[test]
    fn model_preview_builds_read_only_protocol_specific_discovery_configs() {
        for (provider_id, expected_url, expected_format) in [
            (
                "deepseek",
                "https://api.deepseek.com/v1/models",
                ModelFormat::Openai,
            ),
            (
                "anthropic",
                "https://api.anthropic.com/v1/models",
                ModelFormat::Anthropic,
            ),
            (
                "google",
                "https://generativelanguage.googleapis.com/v1beta/models",
                ModelFormat::Google,
            ),
        ] {
            let discovery = builtin_model_discovery(provider_id).unwrap();
            assert_eq!(discovery.url, expected_url);
            assert_eq!(discovery.format, expected_format);
        }
        assert!(builtin_model_discovery("unknown-provider").is_err());

        for (protocol, expected_format) in [
            (CustomProviderProtocol::OpenaiChat, ModelFormat::Openai),
            (CustomProviderProtocol::OpenaiResponses, ModelFormat::Openai),
            (CustomProviderProtocol::Anthropic, ModelFormat::Anthropic),
            (CustomProviderProtocol::Gemini, ModelFormat::Google),
        ] {
            let discovery =
                custom_model_discovery(protocol, "https://models.example.com/v1/").unwrap();
            assert_eq!(discovery.url, "https://models.example.com/v1/models");
            assert_eq!(discovery.format, expected_format);
        }
        assert!(
            custom_model_discovery(CustomProviderProtocol::OpenaiChat, "http://example.com/v1")
                .is_err()
        );
    }

    fn configured(entry: &Entry) -> Result<bool, String> {
        Ok(read(entry)?.is_some())
    }

    fn mock_entry() -> Entry {
        Entry::new_with_credential(Box::new(MockCredential::default()))
    }

    #[test]
    fn saves_replaces_and_removes_only_the_selected_provider() {
        let first = mock_entry();
        let second = mock_entry();
        assert!(!configured(&first).unwrap());
        save(&first, " test-first ").unwrap();
        save(&second, "test-second").unwrap();
        assert!(configured(&first).unwrap());
        assert_eq!(first.get_password().unwrap(), "test-first");
        save(&first, "test-replacement").unwrap();
        assert_eq!(first.get_password().unwrap(), "test-replacement");
        remove(&first).unwrap();
        remove(&first).unwrap();
        assert!(!configured(&first).unwrap());
        assert_eq!(second.get_password().unwrap(), "test-second");
    }

    #[test]
    fn rejects_invalid_keys_without_replacing_saved_credentials() {
        let entry = mock_entry();
        save(&entry, "test-original").unwrap();
        for invalid in [
            "".to_string(),
            "a b".into(),
            "a\nb".into(),
            "a".repeat(2049),
        ] {
            assert!(save(&entry, &invalid).is_err());
            assert_eq!(entry.get_password().unwrap(), "test-original");
        }
        assert!(validate_provider("unknown-provider").is_err());
    }

    #[test]
    fn returns_errors_without_leaking_credentials_or_overwriting_them() {
        let entry = mock_entry();
        save(&entry, "test-original").unwrap();
        let mock = entry
            .get_credential()
            .downcast_ref::<MockCredential>()
            .unwrap();
        mock.set_error(Error::BadEncoding(b"private-key".to_vec()));
        let error = configured(&entry).unwrap_err();
        assert!(!error.contains("private-key"));
        mock.set_error(Error::BadEncoding(b"private-key".to_vec()));
        assert!(save(&entry, "test-new").is_err());
        assert_eq!(entry.get_password().unwrap(), "test-original");
        mock.set_error(Error::BadEncoding(b"private-key".to_vec()));
        assert!(remove(&entry).is_err());
        assert!(configured(&entry).unwrap());
    }

    #[test]
    fn status_serialization_contains_no_secret() {
        let status = ProviderStatus {
            id: "account-1".into(),
            provider_id: "deepseek".into(),
            custom_provider: None,
            account_name: "工作账号".into(),
            configured: true,
            enabled: false,
            masked_key: Some(mask_key("secret-key-1234")),
            model_catalog: ModelCatalog::default(),
        };
        assert_eq!(
            serde_json::to_value(status).unwrap(),
            serde_json::json!({ "id": "account-1", "providerId": "deepseek", "accountName": "工作账号", "configured": true, "enabled": false, "maskedKey": "••••1234", "modelCatalog": { "models": [], "state": "notLoaded", "updatedAt": null, "error": null } })
        );
    }

    #[test]
    fn never_reveals_short_keys_and_status_tracks_key_removal() {
        assert_eq!(mask_key("12345678"), "••••••••");
        let entry = mock_entry();
        save(&entry, "test-secret-5678").unwrap();
        let account = ProviderAccount {
            id: "deepseek".into(),
            provider_id: "deepseek".into(),
            custom_provider: None,
            account_name: String::new(),
            enabled: false,
            model_catalog: ModelCatalog::default(),
            model_sync_version: String::new(),
        };
        let status = super::status(&account, read(&entry).unwrap().as_deref());
        assert_eq!(status.masked_key.as_deref(), Some("••••5678"));
        assert!(!status.enabled);
        remove(&entry).unwrap();
        let account = ProviderAccount {
            id: "deepseek".into(),
            provider_id: "deepseek".into(),
            custom_provider: None,
            account_name: String::new(),
            enabled: false,
            model_catalog: ModelCatalog::default(),
            model_sync_version: String::new(),
        };
        let status = super::status(&account, read(&entry).unwrap().as_deref());
        assert!(!status.configured);
        assert!(status.masked_key.is_none());
    }

    #[derive(Default)]
    struct MemoryCredentials(std::cell::RefCell<BTreeMap<String, String>>);
    impl Credentials for MemoryCredentials {
        fn read(&self, id: &str) -> Result<Option<String>, String> {
            Ok(self.0.borrow().get(id).cloned())
        }
        fn save(&self, id: &str, secret: &str) -> Result<(), String> {
            self.0.borrow_mut().insert(id.into(), secret.into());
            Ok(())
        }
        fn remove(&self, id: &str) -> Result<(), String> {
            self.0.borrow_mut().remove(id);
            Ok(())
        }
    }
    fn test_path() -> std::path::PathBuf {
        std::env::temp_dir()
            .join(format!(
                "rawer-provider-test-{}",
                uuid::Uuid::new_v4().simple()
            ))
            .join("preferences.json")
    }
    #[test]
    fn custom_provider_is_persisted_resolved_and_keeps_its_key_out_of_the_config() {
        let path = test_path();
        let store = MemoryCredentials::default();
        let saved = save_custom_account(
            &path,
            &store,
            None,
            " Team gateway ",
            CustomProviderProtocol::OpenaiResponses,
            " http://localhost:11434/v1/ ",
            " Work ",
            Some("test-custom-secret"),
        )
        .unwrap();

        let custom = saved.custom_provider.as_ref().unwrap();
        assert_eq!(custom.name, "Team gateway");
        assert_eq!(custom.protocol, CustomProviderProtocol::OpenaiResponses);
        assert_eq!(custom.base_url, "http://localhost:11434/v1");
        assert_eq!(
            custom.model_discovery_url.as_deref(),
            Some("http://localhost:11434/v1/models")
        );
        assert_eq!(saved.model_catalog.state, ModelSyncState::NotLoaded);
        let StoredPreferences::Accounts(mut preferences) = read_preferences(&path).unwrap() else {
            panic!("expected account preferences");
        };
        assert_eq!(
            account_model_discovery(preferences.accounts.first().unwrap())
                .unwrap()
                .unwrap()
                .format,
            crate::provider_models::ModelFormat::Openai
        );
        preferences.accounts[0].model_catalog = ModelCatalog {
            models: vec![ProviderModel {
                id: "chat-model".into(),
                name: "Chat Model".into(),
                created_at: None,
            }],
            state: ModelSyncState::Ready,
            updated_at: Some(1),
            error: None,
        };
        persist(&path, &preferences).unwrap();

        let persisted = fs::read_to_string(&path).unwrap();
        assert!(persisted.contains("\"customProvider\""));
        assert!(!persisted.contains("test-custom-secret"));
        let selection = crate::agent::protocol::AgentModelSelection {
            provider_id: saved.provider_id.clone(),
            account_id: saved.id.clone(),
            model_id: "chat-model".into(),
        };
        let (resolved, connection) =
            resolve_agent_model_from_preferences(&path, &store, Some(&selection)).unwrap();
        assert_eq!(resolved.provider_id, saved.provider_id);
        assert_eq!(connection.base_url, "http://localhost:11434/v1");
        assert_eq!(connection.api_key, "test-custom-secret");
        assert_eq!(
            connection.protocol,
            crate::agent::protocol::AgentApiProtocol::OpenaiResponses
        );

        delete_account(&path, &store, &saved.id).unwrap();
        assert!(load_statuses(&path, &store).unwrap().is_empty());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn custom_provider_rejects_remote_http_and_unsafe_urls() {
        let path = test_path();
        let store = MemoryCredentials::default();
        for base_url in [
            "http://example.com/v1",
            "https://user:secret@example.com/v1",
            "file:///tmp/models",
        ] {
            let error = save_custom_account(
                &path,
                &store,
                None,
                "Custom",
                CustomProviderProtocol::OpenaiChat,
                base_url,
                "",
                Some("test-secret"),
            )
            .unwrap_err();
            assert!(error.contains("有效的供应商地址"), "{error}");
            assert!(store.0.borrow().is_empty());
        }
        assert!(!path.exists());
    }

    #[test]
    fn custom_provider_uses_protocol_specific_model_discovery_and_chat_support() {
        let path = test_path();
        let store = MemoryCredentials::default();
        for (protocol, expected_format, expected_agent_protocol) in [
            (
                CustomProviderProtocol::OpenaiChat,
                ModelFormat::Openai,
                Some(crate::agent::protocol::AgentApiProtocol::OpenaiChat),
            ),
            (
                CustomProviderProtocol::OpenaiResponses,
                ModelFormat::Openai,
                Some(crate::agent::protocol::AgentApiProtocol::OpenaiResponses),
            ),
            (
                CustomProviderProtocol::Anthropic,
                ModelFormat::Anthropic,
                Some(crate::agent::protocol::AgentApiProtocol::Anthropic),
            ),
            (
                CustomProviderProtocol::Gemini,
                ModelFormat::Google,
                Some(crate::agent::protocol::AgentApiProtocol::Gemini),
            ),
        ] {
            let saved = save_custom_account(
                &path,
                &store,
                None,
                "Custom",
                protocol,
                "https://models.example.com/v1",
                "",
                Some("test-secret"),
            )
            .unwrap();
            let StoredPreferences::Accounts(preferences) = read_preferences(&path).unwrap() else {
                panic!("expected account preferences");
            };
            let account = preferences
                .accounts
                .iter()
                .find(|account| account.id == saved.id)
                .unwrap();
            assert_eq!(
                account_model_discovery(account).unwrap().unwrap().format,
                expected_format
            );
            assert_eq!(
                account_agent_connection_config(account)
                    .ok()
                    .map(|(_, protocol)| protocol),
                expected_agent_protocol
            );
        }
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn multiple_accounts_survive_reload_and_mutate_independently() {
        let path = test_path();
        let store = MemoryCredentials::default();
        let first = save_account(
            &path,
            &store,
            "deepseek",
            None,
            "个人",
            Some("test-personal-1111"),
        )
        .unwrap();
        let second = save_account(
            &path,
            &store,
            "deepseek",
            None,
            "工作",
            Some("test-work-2222"),
        )
        .unwrap();
        assert_ne!(first.id, second.id);
        assert_eq!(load_statuses(&path, &store).unwrap().len(), 2);
        set_enabled(&path, &store, &first.id, false).unwrap();
        let updated = save_account(
            &path,
            &store,
            "deepseek",
            Some(&first.id),
            "个人新名称",
            None,
        )
        .unwrap();
        assert!(!updated.enabled);
        assert_eq!(updated.masked_key.as_deref(), Some("••••1111"));
        save_account(
            &path,
            &store,
            "deepseek",
            Some(&first.id),
            "个人",
            Some("test-replaced-3333"),
        )
        .unwrap();
        assert_eq!(
            store.read(&first.id).unwrap().as_deref(),
            Some("test-replaced-3333")
        );
        assert_eq!(
            store.read(&second.id).unwrap().as_deref(),
            Some("test-work-2222")
        );
        assert!(
            save_account(
                &path,
                &store,
                "openai",
                Some(&first.id),
                "",
                Some("invalid-target")
            )
            .is_err()
        );
        delete_account(&path, &store, &first.id).unwrap();
        let remaining = load_statuses(&path, &store).unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, second.id);
        assert!(remaining[0].enabled);
        let disk = fs::read_to_string(&path).unwrap();
        assert!(!disk.contains("test-work"));
        assert!(!disk.contains("test-replaced"));
        assert!(set_enabled(&path, &store, &first.id, true).is_err());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
    #[test]
    fn migrates_legacy_credentials_once_without_overwriting_or_resurrecting() {
        let path = test_path();
        let store = MemoryCredentials::default();
        store.save("deepseek", "legacy-secret-1111").unwrap();
        crate::atomic_file::write_json(&path, &serde_json::json!({"deepseek": false})).unwrap();
        let migrated = load_statuses(&path, &store).unwrap();
        assert_eq!(migrated.len(), 1);
        assert_eq!(migrated[0].id, "deepseek");
        assert_eq!(migrated[0].provider_id, "deepseek");
        assert!(!migrated[0].enabled);
        let new = save_account(
            &path,
            &store,
            "deepseek",
            None,
            "新账号",
            Some("new-secret-2222"),
        )
        .unwrap();
        assert_eq!(
            store.read("deepseek").unwrap().as_deref(),
            Some("legacy-secret-1111")
        );
        delete_account(&path, &store, "deepseek").unwrap();
        store.save("deepseek", "stray-legacy-key").unwrap();
        let reloaded = load_statuses(&path, &store).unwrap();
        assert_eq!(reloaded.len(), 1);
        assert_eq!(reloaded[0].id, new.id);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
    #[test]
    fn migrates_credentials_even_without_a_legacy_preferences_file() {
        let path = test_path();
        let store = MemoryCredentials::default();
        store.save("openai", "legacy-secret-1234").unwrap();
        let accounts = load_statuses(&path, &store).unwrap();
        assert_eq!(accounts.len(), 1);
        assert_eq!(accounts[0].id, "openai");
        assert!(accounts[0].enabled);
        fs::write(&path, "invalid").unwrap();
        assert!(load_preferences(&path, &store).is_err());
        assert_eq!(
            store.read("openai").unwrap().as_deref(),
            Some("legacy-secret-1234")
        );
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
    #[test]
    fn invalid_account_operations_leave_existing_credentials_intact() {
        let path = test_path();
        let store = MemoryCredentials::default();
        let first =
            save_account(&path, &store, "deepseek", None, "", Some("test-original")).unwrap();
        assert!(save_account(&path, &store, "deepseek", None, "", None).is_err());
        assert!(
            save_account(
                &path,
                &store,
                "deepseek",
                Some(&first.id),
                "",
                Some("bad key")
            )
            .is_err()
        );
        assert!(
            save_account(
                &path,
                &store,
                "deepseek",
                Some("missing"),
                "",
                Some("test-key")
            )
            .is_err()
        );
        assert!(delete_account(&path, &store, "missing").is_err());
        assert_eq!(
            store.read(&first.id).unwrap().as_deref(),
            Some("test-original")
        );
        assert_eq!(load_statuses(&path, &store).unwrap().len(), 1);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
    #[test]
    fn persists_model_lists_per_account_and_retains_previous_list_on_refresh_failure() {
        let path = test_path();
        let store = MemoryCredentials::default();
        let first = save_account(
            &path,
            &store,
            "deepseek",
            None,
            "个人",
            Some("test-personal"),
        )
        .unwrap();
        let second =
            save_account(&path, &store, "deepseek", None, "工作", Some("test-work")).unwrap();
        let ticket = begin_refresh(&path, &store, &first.id).unwrap();
        let models = vec![ProviderModel {
            id: "model-a".into(),
            name: "Model A".into(),
            created_at: None,
        }];
        complete_refresh(&path, &store, &ticket, Ok(models.clone())).unwrap();
        let ticket = begin_refresh(&path, &store, &first.id).unwrap();
        let failed =
            complete_refresh(&path, &store, &ticket, Err(DiscoveryError::Network)).unwrap();
        assert_eq!(failed.model_catalog.models, models);
        assert_eq!(failed.model_catalog.state, ModelSyncState::Error);
        let reloaded = load_statuses(&path, &store).unwrap();
        assert_eq!(reloaded[0].model_catalog.models, models);
        assert!(reloaded[1].model_catalog.models.is_empty());
        assert_eq!(reloaded[1].id, second.id);
        let renamed =
            save_account(&path, &store, "deepseek", Some(&first.id), "新名称", None).unwrap();
        assert_eq!(renamed.model_catalog.models, models);
        let disk = fs::read_to_string(&path).unwrap();
        assert!(disk.contains("model-a"));
        assert!(!disk.contains("test-personal"));
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
    #[test]
    fn rejects_stale_model_results_after_key_replacement_refresh_or_deletion() {
        let path = test_path();
        let store = MemoryCredentials::default();
        let first =
            save_account(&path, &store, "deepseek", None, "", Some("test-original")).unwrap();
        let old = begin_refresh(&path, &store, &first.id).unwrap();
        save_account(
            &path,
            &store,
            "deepseek",
            Some(&first.id),
            "",
            Some("test-new"),
        )
        .unwrap();
        let stale = complete_refresh(
            &path,
            &store,
            &old,
            Ok(vec![ProviderModel {
                id: "old-model".into(),
                name: "Old Model".into(),
                created_at: None,
            }]),
        )
        .unwrap();
        assert_eq!(stale.model_catalog.state, ModelSyncState::NotLoaded);
        assert!(stale.model_catalog.models.is_empty());
        let older = begin_refresh(&path, &store, &first.id).unwrap();
        let newer = begin_refresh(&path, &store, &first.id).unwrap();
        complete_refresh(&path, &store, &newer, Ok(vec![])).unwrap();
        let stale = complete_refresh(&path, &store, &older, Err(DiscoveryError::Auth)).unwrap();
        assert_eq!(stale.model_catalog.state, ModelSyncState::Ready);
        delete_account(&path, &store, &first.id).unwrap();
        assert!(complete_refresh(&path, &store, &newer, Ok(vec![])).is_err());
        assert!(load_statuses(&path, &store).unwrap().is_empty());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
    #[test]
    fn preexisting_custom_accounts_default_to_openai_chat() {
        let path = test_path();
        let store = MemoryCredentials::default();
        let account_id = "50c590bd-42c9-4a8b-bfc2-f68aa96f2c4e";
        let provider_id = "custom-50c590bd42c94a8bbfc2f68aa96f2c4e";
        store.save(account_id, "test-key").unwrap();
        crate::atomic_file::write_json(
            &path,
            &serde_json::json!({"accounts":[{
                "id": account_id,
                "providerId": provider_id,
                "customProvider": {
                    "id": provider_id,
                    "name": "Legacy provider",
                    "baseUrl": "https://models.example.com/v1",
                    "modelDiscoveryUrl": null,
                    "manualModels": ["ignored-legacy-model"]
                },
                "accountName": "旧账号",
                "enabled": true
            }]}),
        )
        .unwrap();
        let old = load_statuses(&path, &store).unwrap();
        assert_eq!(old[0].model_catalog.state, ModelSyncState::NotLoaded);
        assert_eq!(
            old[0].custom_provider.as_ref().unwrap().protocol,
            CustomProviderProtocol::OpenaiChat
        );
        assert!(old[0].configured);
        let StoredPreferences::Accounts(preferences) = read_preferences(&path).unwrap() else {
            panic!("expected account preferences");
        };
        assert_eq!(
            account_model_discovery(preferences.accounts.first().unwrap())
                .unwrap()
                .unwrap()
                .url,
            "https://models.example.com/v1/models"
        );
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
}
