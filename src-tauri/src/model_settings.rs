use crate::provider_models::{
    DiscoveryError, ModelCatalog, ModelDiscovery, ModelSyncState, ProviderModel, fetch_models,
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
}
fn providers() -> &'static [ProviderDefinition] {
    static CATALOG: OnceLock<Vec<ProviderDefinition>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/features/settings/providers.json"))
            .expect("invalid bundled provider catalog")
    })
}
fn validate_provider(id: &str) -> Result<(), String> {
    if providers().iter().any(|provider| provider.id == id) {
        Ok(())
    } else {
        Err("不支持的模型厂商".into())
    }
}
static CREDENTIAL_ACCESS: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ProviderAccount {
    id: String,
    provider_id: String,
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
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderStatus {
    id: String,
    provider_id: String,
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
fn load_preferences(path: &Path, store: &impl Credentials) -> Result<Preferences, String> {
    let stored = match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| "供应商账号配置格式无效")?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            StoredPreferences::Legacy(BTreeMap::new())
        }
        Err(_) => return Err("无法读取供应商账号配置".into()),
    };
    match stored {
        StoredPreferences::Accounts(preferences) => {
            let mut ids = std::collections::HashSet::new();
            for account in &preferences.accounts {
                validate_provider(&account.provider_id)?;
                if !ids.insert(&account.id)
                    || (account.id != account.provider_id
                        && uuid::Uuid::parse_str(&account.id).is_err())
                {
                    return Err("供应商账号标识无效".into());
                }
            }
            Ok(preferences)
        }
        StoredPreferences::Legacy(enabled) => {
            // Preserve old keyring entry names; migration never copies a secret to disk.
            let mut preferences = Preferences::default();
            for provider in providers() {
                if store.read(&provider.id)?.is_some() {
                    preferences.accounts.push(ProviderAccount {
                        id: provider.id.clone(),
                        provider_id: provider.id.clone(),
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
    validate_provider(provider_id)?;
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
        None => ProviderAccount {
            id: uuid::Uuid::new_v4().to_string(),
            provider_id: provider_id.into(),
            account_name: String::new(),
            enabled: true,
            model_catalog: ModelCatalog::default(),
            model_sync_version: String::new(),
        },
    };
    let previous = store.read(&account.id)?;
    let secret = key.or(previous.as_deref()).ok_or("请输入 API Key")?;
    account.account_name = name.into();
    if key.is_some() {
        account.model_catalog = ModelCatalog::default();
        account.model_sync_version = uuid::Uuid::new_v4().to_string();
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
    let config = providers()
        .iter()
        .find(|item| item.id == account.provider_id)
        .ok_or("不支持的模型厂商")?
        .model_discovery
        .clone();
    account.model_sync_version = uuid::Uuid::new_v4().to_string();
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
            .join(format!("rawer-provider-test-{}", uuid::Uuid::new_v4()))
            .join("preferences.json")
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
    fn loads_preexisting_accounts_without_model_fields_and_marks_unsupported_discovery() {
        let path = test_path();
        let store = MemoryCredentials::default();
        store.save("minimax", "test-key").unwrap();
        crate::atomic_file::write_json(&path, &serde_json::json!({"accounts":[{"id":"minimax","providerId":"minimax","accountName":"旧账号","enabled":true}]})).unwrap();
        let old = load_statuses(&path, &store).unwrap();
        assert_eq!(old[0].model_catalog.state, ModelSyncState::NotLoaded);
        let ticket = begin_refresh(&path, &store, "minimax").unwrap();
        let updated = complete_refresh(
            &path,
            &store,
            &ticket,
            fetch_models(ticket.config.as_ref(), &ticket.secret),
        )
        .unwrap();
        assert_eq!(updated.model_catalog.state, ModelSyncState::Unsupported);
        assert!(updated.model_catalog.models.is_empty());
        assert!(updated.configured);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
}
