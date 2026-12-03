use super::protocol::{AgentPhotoSnapshot, AgentPreviewResult, AgentSendRequest};

const MAX_RETOUCH_STROKES: u32 = 128;

fn valid_photo(photo: &AgentPhotoSnapshot) -> bool {
    let image = &photo.image;
    image.mime_type == "image/jpeg"
        && (1..=1600).contains(&image.width)
        && (1..=1600).contains(&image.height)
        && image.data_base64.starts_with("/9j/")
        && image.data_base64.len() <= (2 * 1024 * 1024_usize).div_ceil(3) * 4
        && photo.parameters.as_object().is_some_and(|p| p.len() == 11)
        && photo
            .geometry
            .as_ref()
            .is_none_or(serde_json::Value::is_object)
        && photo
            .rendered_crop
            .as_ref()
            .is_none_or(serde_json::Value::is_object)
        && photo
            .source_aspect
            .is_none_or(|aspect| aspect.is_finite() && aspect > 0.0)
        && photo.removal.as_ref().is_none_or(|removal| {
            removal.marked_count <= MAX_RETOUCH_STROKES
                && removal
                    .removed_marks
                    .is_none_or(|count| count <= MAX_RETOUCH_STROKES)
                && removal
                    .removed_dust
                    .is_none_or(|count| count <= MAX_RETOUCH_STROKES)
        })
}

pub(super) fn prepare_preview(result: AgentPreviewResult) -> Result<AgentPreviewResult, String> {
    if result.kind != "preview_result"
        || [
            &result.request_id,
            &result.conversation_id,
            &result.photo_id,
            &result.preview_id,
        ]
        .iter()
        .any(|id| id.trim().is_empty() || id.len() > 1024)
        || match (&result.snapshot, &result.error) {
            (Some(photo), None) => !valid_photo(photo),
            (None, Some(error)) => error != "Preview unavailable",
            _ => true,
        }
    {
        return Err("预览响应无效".into());
    }
    Ok(result)
}

/// Validate the message before forwarding it to Node.
pub(super) fn prepare(request: AgentSendRequest) -> Result<AgentSendRequest, String> {
    if request.kind != "send"
        || request.request_id.trim().is_empty()
        || request.conversation_id.trim().is_empty()
        || request.photo_id.trim().is_empty()
        || (request.prompt.trim().is_empty() && request.attachments.is_empty())
        || request
            .photo
            .as_ref()
            .is_some_and(|photo| !valid_photo(photo))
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

    #[test]
    fn preview_preserves_geometry_and_the_uncropped_aspect() {
        let mut result = json!({
            "type":"preview_result", "requestId":"r", "conversationId":"c", "photoId":"p", "previewId":"frame",
            "snapshot": {
                "isRaw":false,
                "parameters":{"light":{},"color":{},"effects":{},"curves":{},"mixer":{},"grading":{},"details":{},"optics":{},"lensBlur":{},"calibration":{},"crop":{}},
                "sourceAspect":1.5,
                "geometry":{"upright":"off","vertical":0,"horizontal":0,"rotate":0,"aspect":0,"scale":100,"offsetX":0,"offsetY":0,"orientation":{"turns":1,"flipX":true,"flipY":false}},
                "renderedCrop":{"x":0,"y":0.1,"width":1,"height":0.8,"angle":0,"aspect":null,"locked":false},
                "removal":{"markedCount":0,"removedMarks":1,"removedDust":0},
                "image":{"mimeType":"image/jpeg","width":800,"height":1000,"dataBase64":"/9j/2Q=="}
            }
        });
        let prepared = prepare_preview(serde_json::from_value(result.clone()).unwrap()).unwrap();
        assert_eq!(serde_json::to_value(prepared).unwrap(), result);
        let mut invalid = result.clone();
        invalid["snapshot"]["geometry"] = json!(false);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["removal"]["removedDust"] = json!(129);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        result["snapshot"]["sourceAspect"] = json!(0);
        assert!(prepare_preview(serde_json::from_value(result).unwrap()).is_err());
    }

    #[test]
    fn preview_results_require_one_bounded_snapshot_or_fixed_failure() {
        let base = json!({"type":"preview_result", "requestId":"r", "conversationId":"c", "photoId":"p", "previewId":"frame", "error":"Preview unavailable"});
        assert!(prepare_preview(serde_json::from_value(base.clone()).unwrap()).is_ok());
        let mut arbitrary_error = base.clone();
        arbitrary_error["error"] = json!("private data");
        assert!(prepare_preview(serde_json::from_value(arbitrary_error).unwrap()).is_err());
        let mut missing = base.clone();
        missing.as_object_mut().unwrap().remove("error");
        assert!(prepare_preview(serde_json::from_value(missing).unwrap()).is_err());
        let mut oversized = base;
        oversized.as_object_mut().unwrap().remove("error");
        oversized["snapshot"] = json!({"isRaw":false,"parameters":{},"image":{"mimeType":"image/jpeg","width":1601,"height":900,"dataBase64":"/9j/2Q=="}});
        assert!(prepare_preview(serde_json::from_value(oversized).unwrap()).is_err());
    }
}
