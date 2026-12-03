use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentModelSelection {
    pub provider_id: String,
    pub account_id: String,
    pub model_id: String,
}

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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) photo: Option<AgentPhotoSnapshot>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPreviewImage {
    pub(super) mime_type: String,
    pub(super) width: u32,
    pub(super) height: u32,
    pub(super) data_base64: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentRemovalPreview {
    pub(super) marked_count: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) removed_marks: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) removed_dust: Option<u32>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoSnapshot {
    pub(super) is_raw: bool,
    pub(super) parameters: serde_json::Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) source_aspect: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) geometry: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) rendered_crop: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) removal: Option<AgentRemovalPreview>,
    pub(super) image: AgentPreviewImage,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPreviewResult {
    #[serde(rename = "type")]
    pub(super) kind: String,
    pub(super) request_id: String,
    pub(super) conversation_id: String,
    pub(super) photo_id: String,
    pub(super) preview_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) snapshot: Option<AgentPhotoSnapshot>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) error: Option<String>,
}
