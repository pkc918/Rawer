use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashSet,
    io::Read,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum ModelFormat {
    Openai,
    Anthropic,
    Google,
}
#[derive(Clone, Debug, Deserialize)]
pub(crate) struct ModelDiscovery {
    pub url: String,
    pub format: ModelFormat,
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProviderModel {
    pub id: String,
    pub name: String,
    // OpenAI-compatible providers use Unix seconds; Anthropic uses an RFC 3339 string.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<Value>,
}
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) enum ModelSyncState {
    #[default]
    NotLoaded,
    Ready,
    Error,
    Unsupported,
}
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModelCatalog {
    pub models: Vec<ProviderModel>,
    pub state: ModelSyncState,
    pub updated_at: Option<u64>,
    pub error: Option<String>,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum DiscoveryError {
    Unsupported,
    Auth,
    RateLimited,
    Network,
    InvalidResponse,
    TooLarge,
}
impl DiscoveryError {
    pub fn message(self) -> &'static str {
        match self {
            Self::Unsupported => "此供应商暂未接入模型列表查询",
            Self::Auth => "无法获取模型列表，请检查 API Key 及访问权限",
            Self::RateLimited => "模型列表查询受到限流，请稍后重试",
            Self::Network => "无法连接供应商，请检查网络后重试",
            Self::InvalidResponse => "供应商返回的模型列表格式无效，请稍后重试",
            Self::TooLarge => "模型列表超过读取限制，请稍后重试",
        }
    }
}
impl ModelCatalog {
    pub fn apply(&mut self, result: Result<Vec<ProviderModel>, DiscoveryError>) {
        match result {
            Ok(models) => {
                self.models = models;
                self.state = ModelSyncState::Ready;
                self.updated_at = Some(
                    SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as u64,
                );
                self.error = None;
            }
            Err(error) => {
                self.state = if error == DiscoveryError::Unsupported {
                    ModelSyncState::Unsupported
                } else {
                    ModelSyncState::Error
                };
                self.error = Some(error.message().into());
            }
        }
    }
}
struct ModelPage {
    models: Vec<ProviderModel>,
    next: Option<String>,
}
fn parse_page(value: Value, format: ModelFormat) -> Result<ModelPage, DiscoveryError> {
    let invalid = DiscoveryError::InvalidResponse;
    if !value.is_object() || value.get("error").is_some() {
        return Err(invalid);
    }
    let rows = if format == ModelFormat::Google {
        match value.get("models") {
            Some(rows) => rows.as_array().ok_or(invalid)?.as_slice(),
            None => &[],
        }
    } else {
        value
            .get("data")
            .and_then(Value::as_array)
            .ok_or(invalid)?
            .as_slice()
    };
    let mut models = Vec::new();
    for row in rows {
        let id = row
            .get(if format == ModelFormat::Google {
                "name"
            } else {
                "id"
            })
            .and_then(Value::as_str)
            .ok_or(invalid)?;
        let id = if format == ModelFormat::Google {
            id.strip_prefix("models/").ok_or(invalid)?
        } else {
            id
        };
        if id.is_empty() || id.len() > 256 || id.chars().any(char::is_whitespace) {
            return Err(invalid);
        }
        let name = row
            .get(if format == ModelFormat::Google {
                "displayName"
            } else {
                "display_name"
            })
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(id);
        if name.len() > 1024 {
            return Err(invalid);
        }
        models.push(ProviderModel {
            id: id.into(),
            name: name.into(),
            created_at: match format {
                ModelFormat::Openai => row
                    .get("created")
                    .filter(|value| value.as_u64().is_some())
                    .cloned(),
                ModelFormat::Anthropic => row
                    .get("created_at")
                    .filter(|value| value.as_str().is_some_and(|s| s.len() <= 64))
                    .cloned(),
                ModelFormat::Google => None,
            },
        });
    }
    let next = if format == ModelFormat::Google {
        value
            .get("nextPageToken")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
    } else if value
        .get("has_more")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        Some(
            value
                .get("last_id")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .ok_or(invalid)?
                .to_owned(),
        )
    } else {
        None
    };
    if next.as_ref().is_some_and(|s| s.len() > 4096) {
        return Err(invalid);
    }
    Ok(ModelPage { models, next })
}
fn http_error(status: u16) -> DiscoveryError {
    match status {
        401 | 403 => DiscoveryError::Auth,
        404 | 405 => DiscoveryError::Unsupported,
        429 => DiscoveryError::RateLimited,
        _ => DiscoveryError::Network,
    }
}
fn is_loopback_host(host: &str) -> bool {
    host.eq_ignore_ascii_case("localhost")
        || host == "127.0.0.1"
        || host.eq_ignore_ascii_case("[::1]")
        || host == "::1"
}
pub(crate) fn is_supported_api_url(url: &reqwest::Url) -> bool {
    let scheme_allowed = match url.scheme() {
        "https" => true,
        "http" => url.host_str().is_some_and(is_loopback_host),
        _ => false,
    };
    scheme_allowed
        && url.host_str().is_some()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
}
fn anthropic_accepts_bearer_auth(url: &reqwest::Url) -> bool {
    let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
    host != "api.anthropic.com"
        && !host.ends_with(".anthropic.com")
        && !(host.starts_with("bedrock-") && host.ends_with(".amazonaws.com"))
}
fn request(
    client: &reqwest::blocking::Client,
    config: &ModelDiscovery,
    secret: &str,
    cursor: Option<&str>,
) -> Result<reqwest::blocking::RequestBuilder, DiscoveryError> {
    let mut url = reqwest::Url::parse(&config.url).map_err(|_| DiscoveryError::InvalidResponse)?;
    if !is_supported_api_url(&url) {
        return Err(DiscoveryError::InvalidResponse);
    }
    match config.format {
        ModelFormat::Google => {
            url.query_pairs_mut().append_pair("pageSize", "1000");
            if let Some(cursor) = cursor {
                url.query_pairs_mut().append_pair("pageToken", cursor);
            }
        }
        ModelFormat::Anthropic => {
            url.query_pairs_mut().append_pair("limit", "1000");
            if let Some(cursor) = cursor {
                url.query_pairs_mut().append_pair("after_id", cursor);
            }
        }
        ModelFormat::Openai => {
            if let Some(cursor) = cursor {
                url.query_pairs_mut().append_pair("after", cursor);
            }
        }
    }
    let mut key =
        reqwest::header::HeaderValue::from_str(secret).map_err(|_| DiscoveryError::Auth)?;
    key.set_sensitive(true);
    let bearer = if config.format == ModelFormat::Anthropic && anthropic_accepts_bearer_auth(&url) {
        let mut value = reqwest::header::HeaderValue::from_str(&format!("Bearer {secret}"))
            .map_err(|_| DiscoveryError::Auth)?;
        value.set_sensitive(true);
        Some(value)
    } else {
        None
    };
    let builder = client
        .get(url)
        .header(reqwest::header::ACCEPT, "application/json");
    Ok(match config.format {
        ModelFormat::Google => builder.header("x-goog-api-key", key),
        ModelFormat::Anthropic => {
            let builder = builder
                .header("x-api-key", key)
                .header("anthropic-version", "2023-06-01");
            if let Some(bearer) = bearer {
                builder.header(reqwest::header::AUTHORIZATION, bearer)
            } else {
                builder
            }
        }
        ModelFormat::Openai => builder.bearer_auth(secret),
    })
}
fn append_models(
    models: &mut Vec<ProviderModel>,
    model_ids: &mut HashSet<String>,
    page: Vec<ProviderModel>,
) {
    for model in page {
        if model_ids.insert(model.id.clone()) {
            models.push(model);
        }
    }
}
pub(crate) fn fetch_models(
    config: Option<&ModelDiscovery>,
    secret: &str,
) -> Result<Vec<ProviderModel>, DiscoveryError> {
    let config = config.ok_or(DiscoveryError::Unsupported)?;
    let client = reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| DiscoveryError::Network)?;
    let started = Instant::now();
    let mut cursor = None;
    let mut seen = HashSet::new();
    let mut models = Vec::new();
    let mut model_ids = HashSet::new();
    for _ in 0..20 {
        let remaining = Duration::from_secs(25)
            .checked_sub(started.elapsed())
            .ok_or(DiscoveryError::Network)?;
        let response = request(&client, config, secret, cursor.as_deref())?
            .timeout(remaining.min(Duration::from_secs(10)))
            .send()
            .map_err(|_| DiscoveryError::Network)?;
        if !response.status().is_success() {
            return Err(http_error(response.status().as_u16()));
        }
        const MAX_BYTES: u64 = 2 * 1024 * 1024;
        if response
            .content_length()
            .is_some_and(|size| size > MAX_BYTES)
        {
            return Err(DiscoveryError::TooLarge);
        }
        let mut bytes = Vec::new();
        response
            .take(MAX_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| DiscoveryError::Network)?;
        if bytes.len() as u64 > MAX_BYTES {
            return Err(DiscoveryError::TooLarge);
        }
        let page = parse_page(
            serde_json::from_slice(&bytes).map_err(|_| DiscoveryError::InvalidResponse)?,
            config.format,
        )?;
        append_models(&mut models, &mut model_ids, page.models);
        if models.len() > 10000 {
            return Err(DiscoveryError::TooLarge);
        }
        match page.next {
            None => return Ok(models),
            Some(next) if seen.insert(next.clone()) => cursor = Some(next),
            _ => return Err(DiscoveryError::InvalidResponse),
        }
    }
    Err(DiscoveryError::TooLarge)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn preserves_creation_times_and_accepts_previously_saved_catalogs() {
        let page = parse_page(
            json!({"data":[{"id":"new-model","created":1700000000}]}),
            ModelFormat::Openai,
        )
        .unwrap();
        assert_eq!(page.models[0].created_at, Some(json!(1700000000)));
        assert_eq!(
            serde_json::to_value(&page.models[0]).unwrap()["createdAt"],
            json!(1700000000)
        );
        let page = parse_page(
            json!({"data":[{"id":"new-model","created_at":"2026-01-01T00:00:00Z"}]}),
            ModelFormat::Anthropic,
        )
        .unwrap();
        assert_eq!(
            page.models[0].created_at,
            Some(json!("2026-01-01T00:00:00Z"))
        );
        let old: ProviderModel =
            serde_json::from_value(json!({"id":"old-model","name":"Old Model"})).unwrap();
        assert_eq!(old.created_at, None);
    }
    #[test]
    fn deduplicates_across_pages_without_reordering_provider_results() {
        let mut models = Vec::new();
        let mut ids = HashSet::new();
        for body in [
            json!({"data":[{"id":"z-new"},{"id":"a-old"}]}),
            json!({"data":[{"id":"a-old"},{"id":"m-older"}]}),
        ] {
            let page = parse_page(body, ModelFormat::Openai).unwrap();
            append_models(&mut models, &mut ids, page.models);
        }
        assert_eq!(
            models
                .iter()
                .map(|model| model.id.as_str())
                .collect::<Vec<_>>(),
            vec!["z-new", "a-old", "m-older"]
        );
    }
    #[test]
    fn parses_provider_formats_and_pagination_without_preserving_extra_fields() {
        let page = parse_page(
            json!({"data":[{"id":"model-a","secret":"not-stored"}]}),
            ModelFormat::Openai,
        )
        .unwrap();
        assert_eq!(
            page.models[0],
            ProviderModel {
                id: "model-a".into(),
                name: "model-a".into(),
                created_at: None,
            }
        );
        assert!(page.next.is_none());
        let page = parse_page(json!({"data":[{"id":"claude-test","display_name":"Claude Test"}],"has_more":true,"last_id":"cursor"}), ModelFormat::Anthropic).unwrap();
        assert_eq!(page.next.as_deref(), Some("cursor"));
        assert_eq!(page.models[0].name, "Claude Test");
        let page = parse_page(json!({"models":[{"name":"models/gemini-test","displayName":"Gemini Test"}],"nextPageToken":"next"}), ModelFormat::Google).unwrap();
        assert_eq!(page.models[0].id, "gemini-test");
        assert_eq!(page.next.as_deref(), Some("next"));
    }
    #[test]
    fn rejects_malformed_results_and_preserves_cached_models_on_failure() {
        for body in [
            json!({}),
            json!({"data":[{}]}),
            json!({"data":[],"has_more":true}),
            json!({"error":{"message":"private-key"}}),
        ] {
            assert!(parse_page(body, ModelFormat::Openai).is_err());
        }
        let mut cache = ModelCatalog::default();
        cache.apply(Ok(vec![ProviderModel {
            id: "model-a".into(),
            name: "Model A".into(),
            created_at: None,
        }]));
        let timestamp = cache.updated_at;
        cache.apply(Err(http_error(401)));
        assert_eq!(cache.models.len(), 1);
        assert_eq!(cache.updated_at, timestamp);
        assert_eq!(cache.state, ModelSyncState::Error);
        assert!(
            !serde_json::to_string(&cache)
                .unwrap()
                .contains("private-key")
        );
        cache.apply(Ok(vec![]));
        assert!(cache.models.is_empty());
        assert_eq!(cache.state, ModelSyncState::Ready);
    }
    #[test]
    fn only_builds_get_requests_with_header_credentials_and_known_pagination() {
        let client = reqwest::blocking::Client::new();
        for format in [
            ModelFormat::Openai,
            ModelFormat::Anthropic,
            ModelFormat::Google,
        ] {
            let config = ModelDiscovery {
                url: "https://example.com/models".into(),
                format,
            };
            let req = request(&client, &config, "test-key-secret", Some("next/page"))
                .unwrap()
                .build()
                .unwrap();
            assert_eq!(req.method(), reqwest::Method::GET);
            assert!(req.body().is_none());
            assert!(!req.url().as_str().contains("test-key-secret"));
            assert!(!format!("{:?}", req.headers()).contains("test-key-secret"));
        }
        assert_eq!(
            fetch_models(None, "test-key-secret"),
            Err(DiscoveryError::Unsupported)
        );

        for (url, has_bearer) in [
            ("https://api.anthropic.com/v1/models", false),
            (
                "https://bedrock-runtime.us-east-1.amazonaws.com/anthropic/v1/models",
                false,
            ),
            ("https://api.deepseek.com/anthropic/models", true),
        ] {
            let config = ModelDiscovery {
                url: url.into(),
                format: ModelFormat::Anthropic,
            };
            let req = request(&client, &config, "test-key-secret", None)
                .unwrap()
                .build()
                .unwrap();
            assert_eq!(req.headers()["x-api-key"], "test-key-secret");
            assert_eq!(
                req.headers().get(reqwest::header::AUTHORIZATION).is_some(),
                has_bearer
            );
        }
    }
    #[test]
    fn allows_http_only_for_loopback_provider_addresses() {
        for url in [
            "https://example.com/v1/models",
            "http://localhost:11434/v1/models",
            "http://127.0.0.1:8080/v1/models",
            "http://[::1]:8080/v1/models",
        ] {
            assert!(
                is_supported_api_url(&reqwest::Url::parse(url).unwrap()),
                "{url}"
            );
        }
        for url in [
            "http://example.com/v1/models",
            "file:///tmp/models",
            "https://user:secret@example.com/v1/models",
            "https://example.com/v1/models?token=secret",
        ] {
            assert!(
                !is_supported_api_url(&reqwest::Url::parse(url).unwrap()),
                "{url}"
            );
        }
    }
}
