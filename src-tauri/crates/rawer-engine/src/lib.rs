//! Tauri-independent RAW development. See docs/color-engine.md for the v1 contract.
#[cfg(all(target_os = "macos", feature = "apple-raw-reference"))]
mod apple_raw;
mod base_develop;
mod calibration;
mod camera_white_balance;
mod color;
mod crop;
mod curves;
mod decode;
mod details;
mod effects;
mod grading;
mod image;
mod lens_blur;
mod masks;
mod mixer;
mod optics;
mod params;
mod retouch;
mod temperature;
mod user_adjustments;
mod white_balance;
#[cfg(all(target_os = "macos", feature = "apple-raw-reference"))]
pub use apple_raw::{SystemRawControls, SystemRawInfo, SystemRawSession};

pub use base_develop::{DecodedRaw, decode_raw, embedded_preview};
pub use calibration::CalibrationSettings;
pub use crop::CropSettings;
pub use curves::{CurvePoint, CurveSettings, ParametricCurve};
pub use decode::{RawParameters, decode_sensor_data};
pub use details::DetailSettings;
pub use grading::{ColorGrade, GradingSettings};
pub use image::LinearImage;
pub use lens_blur::{DepthMap, DepthPoint, DepthStroke, LensBlurSettings};
pub use masks::MaskSettings;
pub use mixer::{ColorMix, MixerSettings};
pub use optics::{LensProfile, OpticsSettings};
pub use params::{Adjustments, ENGINE_VERSION};
pub use retouch::RetouchStroke;
pub use temperature::{WhiteBalanceCalibration, WhiteBalanceCoordinates};
pub use user_adjustments::{
    OutputDepth, render_png, write_export_png, write_export_png_sized, write_png, write_source_png,
};
pub use white_balance::WhiteBalanceInput;

/// GPU implementation of the v1 preview pipeline. Kept with its CPU/export
/// counterpart and checked against native reference pixels by the browser test.
pub const PREVIEW_FRAGMENT_SHADER: &str = include_str!("preview.frag");

pub type Result<T> = std::result::Result<T, String>;
