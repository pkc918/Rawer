use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentModelSelection {
    pub provider_id: String,
    pub account_id: String,
    pub model_id: String,
}

// Retained for model-resolution tests while model calls are paused.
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

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentReceipt {
    #[serde(rename = "type")]
    pub(super) kind: String,
    pub(super) request_id: String,
    pub(super) conversation_id: String,
    pub(super) message_count: u64,
    pub(super) model_calls: u64,
}

impl AgentSendRequest {
    pub(super) fn validate(&self) -> Result<(), String> {
        if self.kind != "send"
            || self.request_id.trim().is_empty()
            || self.conversation_id.trim().is_empty()
            || self.photo_id.trim().is_empty()
            || (self.prompt.trim().is_empty() && self.attachments.is_empty())
        {
            return Err("发送内容无效".into());
        }
        Ok(())
    }
}

impl AgentReceipt {
    pub(super) fn parse(
        value: Value,
        request_id: &str,
        conversation_id: &str,
    ) -> Result<Self, String> {
        let reply: Self =
            serde_json::from_value(value).map_err(|_| "Agent 接收确认格式无效".to_string())?;
        if reply.kind != "received"
            || reply.request_id != request_id
            || reply.conversation_id != conversation_id
            || reply.message_count == 0
            || reply.model_calls != 0
        {
            return Err("Agent 接收确认与发送内容不匹配".into());
        }
        Ok(reply)
    }
}
