use super::protocol::AgentSendRequest;

/// Diagnostic sends preserve the original controls and never access model credentials.
pub(super) fn prepare(request: AgentSendRequest) -> Result<AgentSendRequest, String> {
    request.validate()?;
    Ok(request)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn diagnostic_preparation_preserves_all_parameters_without_resolving_a_model() {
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
