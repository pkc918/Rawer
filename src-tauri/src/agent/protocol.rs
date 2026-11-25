use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentModelSelection {
    pub provider_id: String,
    pub account_id: String,
    pub model_id: String,
}

#[cfg(test)]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConnection {
    pub api_key: String,
    #[serde(rename = "baseURL")]
    pub base_url: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentAttachment {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) mime_type: String,
    pub(super) byte_length: u64,
    pub(super) data_base64: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentSendRequest {
    #[serde(rename = "type")]
    pub(super) kind: String,
    pub(super) request_id: String,
    pub(super) conversation_id: String,
    pub(super) photo_id: String,
    pub(super) prompt: String,
    pub model: Option<AgentModelSelection>,
    pub(super) teaching_mode: bool,
    pub(super) attachments: Vec<AgentAttachment>,
}
