use super::protocol::{
    AgentMaskPreview, AgentPhotoAnalysis, AgentPhotoSnapshot, AgentPreviewImage,
    AgentPreviewResult, AgentSendRequest,
};
use std::collections::HashMap;

const MAX_RETOUCH_STROKES: u32 = 128;
const MAX_MASKS: usize = 16;
const SMART_MASK_KINDS: [&str; 3] = ["sky", "subject", "background"];
const ANALYSIS_HISTOGRAM_BINS: usize = 32;
const ANALYSIS_REGIONS: usize = 9;

fn valid_masks(masks: &AgentMaskPreview) -> bool {
    if masks.items.len() > MAX_MASKS {
        return false;
    }
    let valid_label = |value: &str| (1..=80).contains(&value.encode_utf16().count());
    let mut sources = HashMap::new();
    for mask in &masks.items {
        let source = mask.source.as_str();
        let adjustments = &mask.adjustments;
        if !valid_label(&mask.id)
            || !valid_label(&mask.name)
            || !(SMART_MASK_KINDS.contains(&source)
                || matches!(
                    source,
                    "brush"
                        | "linear"
                        | "radial"
                        | "color"
                        | "luminance"
                        | "depth"
                        | "landscape"
                        | "object"
                        | "people"
                ))
            || !(-5.0..=5.0).contains(&adjustments.exposure)
            || ![
                adjustments.shadows,
                adjustments.highlights,
                adjustments.saturation,
            ]
            .iter()
            .all(|value| (-100.0..=100.0).contains(value))
            || sources.insert(mask.id.as_str(), source).is_some()
        {
            return false;
        }
    }
    masks.creation.as_ref().is_none_or(|results| {
        results.len() <= SMART_MASK_KINDS.len()
            && results.iter().enumerate().all(|(index, result)| {
                let kind = result.kind.as_str();
                SMART_MASK_KINDS.contains(&kind)
                    && !results[..index]
                        .iter()
                        .any(|previous| previous.kind == kind)
                    && match (result.status.as_str(), result.id.as_deref()) {
                        ("created", Some(id)) => sources.get(id) == Some(&kind),
                        ("modelRequired" | "notFound" | "limit" | "unavailable", None) => true,
                        _ => false,
                    }
            })
    })
}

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
        && photo.masks.as_ref().is_none_or(valid_masks)
        && photo.removal.as_ref().is_none_or(|removal| {
            removal.marked_count <= MAX_RETOUCH_STROKES
                && removal
                    .removed_marks
                    .is_none_or(|count| count <= MAX_RETOUCH_STROKES)
                && removal
                    .removed_dust
                    .is_none_or(|count| count <= MAX_RETOUCH_STROKES)
        })
        && photo
            .analysis
            .as_ref()
            .is_none_or(|analysis| valid_photo_analysis(analysis, image))
}

fn valid_percentage(value: f64) -> bool {
    value.is_finite() && (0.0..=100.0).contains(&value)
}

fn valid_bias(value: f64) -> bool {
    value.is_finite() && (-100.0..=100.0).contains(&value)
}

fn valid_photo_analysis(analysis: &AgentPhotoAnalysis, image: &AgentPreviewImage) -> bool {
    let histogram = &analysis.histogram;
    let histogram_total: f64 = histogram.luma.iter().sum();
    analysis.frame.width == image.width
        && analysis.frame.height == image.height
        && (1..=1600).contains(&analysis.frame.width)
        && (1..=1600).contains(&analysis.frame.height)
        && histogram.luma.len() == ANALYSIS_HISTOGRAM_BINS
        && histogram.luma.iter().all(|value| valid_percentage(*value))
        && (histogram_total == 0.0 || (98.0..=102.0).contains(&histogram_total))
        && [
            histogram.mean,
            histogram.p05,
            histogram.p50,
            histogram.p95,
            histogram.p99,
        ]
        .iter()
        .all(|value| valid_percentage(*value))
        && histogram.p05 <= histogram.p50
        && histogram.p50 <= histogram.p95
        && histogram.p95 <= histogram.p99
        && valid_percentage(analysis.clipping.shadows_pct)
        && valid_percentage(analysis.clipping.highlights_pct)
        && matches!(
            analysis.white_balance.cast.as_str(),
            "warm" | "cool" | "neutral" | "unknown"
        )
        && valid_bias(analysis.white_balance.warm_cool)
        && valid_bias(analysis.white_balance.green_magenta)
        && valid_percentage(analysis.white_balance.sample_pct)
        && valid_percentage(analysis.detail.sharpness)
        && valid_percentage(analysis.detail.noise)
        && analysis.regions.len() == ANALYSIS_REGIONS
        && analysis.regions.iter().enumerate().all(|(index, region)| {
            region.row == (index / 3) as u32
                && region.col == (index % 3) as u32
                && valid_percentage(region.mean_luma)
                && valid_percentage(region.mean_saturation)
                && valid_percentage(region.shadows_pct)
                && valid_percentage(region.highlights_pct)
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

    fn analysis_json() -> serde_json::Value {
        json!({
            "frame": {"width": 800, "height": 1000},
            "histogram": {
                "luma": vec![3.125; 32],
                "mean": 50.0,
                "p05": 5.0,
                "p50": 50.0,
                "p95": 95.0,
                "p99": 99.0
            },
            "clipping": {"shadowsPct": 1.0, "highlightsPct": 2.0},
            "whiteBalance": {
                "cast": "warm",
                "warmCool": 10.0,
                "greenMagenta": -2.0,
                "samplePct": 30.0
            },
            "detail": {"sharpness": 40.0, "noise": 12.0},
            "regions": (0..3).flat_map(|row| (0..3).map(move |col| json!({
                "row": row,
                "col": col,
                "meanLuma": 50.0,
                "meanSaturation": 20.0,
                "shadowsPct": 1.0,
                "highlightsPct": 2.0
            }))).collect::<Vec<_>>()
        })
    }

    #[test]
    fn preparation_preserves_all_parameters() {
        let input = json!({
            "type":"send", "requestId":"one", "conversationId":"a", "photoId":"photo-a",
            "prompt":"检查原始参数", "model":null, "teachingMode":true,
            "attachments":[{"id":"file", "name":"notes.txt", "mimeType":"text/plain", "byteLength":5, "dataBase64":"aGVsbG8="}]
        });
        for locale in [None, Some("zh-CN"), Some("zh-TW"), Some("en"), Some("ja")] {
            let mut input = input.clone();
            if let Some(locale) = locale {
                input["locale"] = json!(locale);
            }
            let request = serde_json::from_value(input.clone()).unwrap();
            assert_eq!(
                serde_json::to_value(prepare(request).unwrap()).unwrap(),
                input
            );
        }
        let mut invalid = input;
        invalid["locale"] = json!("de");
        assert!(serde_json::from_value::<AgentSendRequest>(invalid).is_err());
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
                "masks":{"items":[{"id":"mask","name":"天空","source":"sky","enabled":true,"inverted":false,"adjustments":{"exposure":-0.5,"shadows":0.0,"highlights":-15.0,"saturation":0.0}}],"creation":[{"kind":"sky","status":"created","id":"mask"},{"kind":"subject","status":"notFound"}]},
                "analysis": analysis_json(),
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
        let mut invalid = result.clone();
        invalid["snapshot"]["masks"]["creation"][0]["id"] = json!("other-photo");
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["masks"]["items"][0]["adjustments"]["highlights"] = json!(200);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["masks"]["items"][0]["components"] = json!([]);
        assert!(serde_json::from_value::<AgentPreviewResult>(invalid).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["frame"]["width"] = json!(801);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["histogram"]["luma"] = json!(vec![3.125; 31]);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["histogram"]["p95"] = json!(49.0);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["clipping"]["highlightsPct"] = json!(101.0);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["whiteBalance"]["cast"] = json!("green");
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["detail"]["noise"] = json!(101.0);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["regions"][8]["row"] = json!(0);
        assert!(prepare_preview(serde_json::from_value(invalid).unwrap()).is_err());
        let mut invalid = result.clone();
        invalid["snapshot"]["analysis"]["extra"] = json!(true);
        assert!(serde_json::from_value::<AgentPreviewResult>(invalid).is_err());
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
