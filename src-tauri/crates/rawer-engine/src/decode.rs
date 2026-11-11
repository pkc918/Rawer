//! Stage 1: parse an original file into PhotoCraft's undeveloped sensor model.
use rawer_raw::{Limits, Sensor};
use std::{fs, path::Path};

/// Decode sensor samples only. CR3 uses the isolated CRX codec; all development
/// and colour processing still goes through PhotoCraft.
pub fn decode_sensor_data(bytes: &[u8], limits: &Limits) -> crate::Result<Sensor> {
    if rawer_raw::identify(bytes) == Some(rawer_raw::RawFormat::Cr3) {
        rawer_cr3::decode(bytes, limits).map_err(|e| format!("CR3 解码失败：{e}"))
    } else {
        rawer_raw::decode(bytes, limits).map_err(|e| format!("RAW 解码失败：{e}"))
    }
}

pub(crate) struct DecodedSensor {
    pub sensor: Sensor,
    pub camera: String,
    pub raw_parameters: RawParameters,
    pub preview_jpeg: Option<Vec<u8>>,
    pub preview_space: Option<rawer_raw::PreviewColorSpace>,
}

/// Source measurements exposed to the UI. These are copied from the sensor decoder;
/// no Kelvin, tint, exposure or tone values are inferred here.
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawParameters {
    pub decoder: String,
    pub raw_width: usize,
    pub raw_height: usize,
    pub bit_depth: Option<u8>,
    pub white_balance_coefficients: Option<[f64; 3]>,
    pub black_levels: Vec<f32>,
    pub white_levels: [f32; 3],
    pub active_area: [usize; 4],
    pub crop_area: [usize; 4],
    pub baseline_exposure: f64,
    pub camera_calibrations: Vec<[[f64; 3]; 3]>,
}

pub(crate) fn limits() -> Limits {
    Limits {
        max_width: 32_768,
        max_height: 32_768,
        max_pixels: 80_000_000,
        max_alloc: 768 * 1024 * 1024,
    }
}
pub(crate) fn decode_sensor(path: &Path) -> crate::Result<DecodedSensor> {
    if fs::metadata(path).map_err(|e| e.to_string())?.len() > 256 * 1024 * 1024 {
        return Err("RAW 文件超过 256 MiB 的处理上限".into());
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    if bytes.len() > 256 * 1024 * 1024 {
        return Err("RAW 文件超过 256 MiB 的处理上限".into());
    }
    let limits = limits();
    let sensor = decode_sensor_data(&bytes, &limits)?;
    let camera = format!(
        "{} {}",
        sensor.make.as_deref().unwrap_or(""),
        sensor.model.as_deref().unwrap_or("")
    )
    .trim()
    .to_owned();
    let active = sensor.active;
    let crop = sensor.crop;
    let raw_parameters = RawParameters {
        decoder: if sensor.format == rawer_raw::RawFormat::Cr3 {
            "rawer-cr3"
        } else {
            "rawer-raw"
        }
        .into(),
        raw_width: sensor.width,
        raw_height: sensor.height,
        bit_depth: if sensor.format == rawer_raw::RawFormat::Cr3 {
            rawer_cr3::bit_depth(&bytes).ok()
        } else {
            None
        },
        white_balance_coefficients: sensor.camera_wb,
        black_levels: sensor.black.values.clone(),
        white_levels: sensor.white,
        active_area: [active.x, active.y, active.width, active.height],
        crop_area: [crop.x, crop.y, crop.width, crop.height],
        baseline_exposure: sensor.baseline_exposure,
        camera_calibrations: sensor
            .color
            .calibrations
            .iter()
            .map(|c| c.color_matrix)
            .collect(),
    };
    let previews = rawer_raw::embedded_previews(&bytes);
    let long = |p: &&rawer_raw::Preview| p.width.max(p.height);
    let preview_jpeg = previews
        .iter()
        .filter(|p| long(p) >= 512)
        .min_by_key(long)
        .or_else(|| previews.iter().max_by_key(long))
        .map(|p| p.jpeg.to_vec());
    let preview_space = rawer_raw::embedded_preview_color_space(&bytes);
    Ok(DecodedSensor {
        sensor,
        camera,
        raw_parameters,
        preview_jpeg,
        preview_space,
    })
}
