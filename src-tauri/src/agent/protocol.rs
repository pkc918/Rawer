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
    pub protocol: AgentApiProtocol,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentApiProtocol {
    OpenaiChat,
    OpenaiResponses,
    Anthropic,
    Gemini,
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
pub enum AgentLocale {
    #[serde(rename = "zh-CN")]
    SimplifiedChinese,
    #[serde(rename = "zh-TW")]
    TraditionalChinese,
    #[serde(rename = "en")]
    English,
    #[serde(rename = "ja")]
    Japanese,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) locale: Option<AgentLocale>,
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
#[serde(deny_unknown_fields)]
pub struct AgentMaskAdjustments {
    pub(super) exposure: f64,
    pub(super) shadows: f64,
    pub(super) highlights: f64,
    pub(super) saturation: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct AgentMaskSummary {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) source: String,
    pub(super) enabled: bool,
    pub(super) inverted: bool,
    pub(super) adjustments: AgentMaskAdjustments,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct AgentSmartMaskResult {
    pub(super) kind: String,
    pub(super) status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) id: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct AgentMaskPreview {
    pub(super) items: Vec<AgentMaskSummary>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) creation: Option<Vec<AgentSmartMaskResult>>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoAnalysisFrame {
    pub(super) width: u32,
    pub(super) height: u32,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoHistogram {
    pub(super) luma: Vec<f64>,
    pub(super) mean: f64,
    pub(super) p05: f64,
    pub(super) p50: f64,
    pub(super) p95: f64,
    pub(super) p99: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoClipping {
    pub(super) shadows_pct: f64,
    pub(super) highlights_pct: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoWhiteBalance {
    pub(super) cast: String,
    pub(super) warm_cool: f64,
    pub(super) green_magenta: f64,
    pub(super) sample_pct: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoDetail {
    pub(super) sharpness: f64,
    pub(super) noise: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoRegion {
    pub(super) row: u32,
    pub(super) col: u32,
    pub(super) mean_luma: f64,
    pub(super) mean_saturation: f64,
    pub(super) shadows_pct: f64,
    pub(super) highlights_pct: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentPhotoAnalysis {
    pub(super) frame: AgentPhotoAnalysisFrame,
    pub(super) histogram: AgentPhotoHistogram,
    pub(super) clipping: AgentPhotoClipping,
    pub(super) white_balance: AgentPhotoWhiteBalance,
    pub(super) detail: AgentPhotoDetail,
    pub(super) regions: Vec<AgentPhotoRegion>,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) masks: Option<AgentMaskPreview>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) analysis: Option<AgentPhotoAnalysis>,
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
