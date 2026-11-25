use super::protocol::AgentSendRequest;

/// Validate the message before forwarding it to Node.
pub(super) fn prepare(request: AgentSendRequest) -> Result<AgentSendRequest, String> {
    if request.kind != "send"
        || request.request_id.trim().is_empty()
        || request.conversation_id.trim().is_empty()
        || request.photo_id.trim().is_empty()
        || (request.prompt.trim().is_empty() && request.attachments.is_empty())
    {
        return Err("发送内容无效".into());
    }
    Ok(request)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn preparation_preserves_all_parameters() {
        let input = json!({
            "type":"send", "requestId":"one", "conversationId":"a", "photoId":"photo-a",
            "prompt":"检查原始参数", "model":null, "teachingMode":true,
            "attachments":[{"id":"file", "name":"notes.txt", "mimeType":"text/plain", "byteLength":5, "dataBase64":"aGVsbG8="}]
        });
        let request = serde_json::from_value(input.clone()).unwrap();
        assert_eq!(
            serde_json::to_value(prepare(request).unwrap()).unwrap(),
            input
        );
    }
}
