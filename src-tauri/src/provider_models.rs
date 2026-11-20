use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashSet},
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
pub(crate) struct ProviderModel {
    pub id: String,
    pub name: String,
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
fn request(
    client: &reqwest::blocking::Client,
    config: &ModelDiscovery,
    secret: &str,
    cursor: Option<&str>,
) -> Result<reqwest::blocking::RequestBuilder, DiscoveryError> {
    let mut url = reqwest::Url::parse(&config.url).map_err(|_| DiscoveryError::InvalidResponse)?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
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
    let builder = client
        .get(url)
        .header(reqwest::header::ACCEPT, "application/json");
    Ok(match config.format {
        ModelFormat::Google => builder.header("x-goog-api-key", key),
        ModelFormat::Anthropic => builder
            .header("x-api-key", key)
            .header("anthropic-version", "2023-06-01"),
        ModelFormat::Openai => builder.bearer_auth(secret),
    })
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
    let mut models = BTreeMap::new();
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
        for model in page.models {
            models.insert(model.id.clone(), model);
        }
        if models.len() > 10000 {
            return Err(DiscoveryError::TooLarge);
        }
        match page.next {
            None => return Ok(models.into_values().collect()),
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
                name: "model-a".into()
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
    }
}
