//! Tauri-independent RAW development. See docs/color-engine.md for the v1 contract.
#[cfg(all(target_os = "macos", feature = "apple-raw-reference"))]
mod apple_raw;
mod calibration;
mod camera_look;
mod color;
mod curves;
mod decode;
mod details;
mod effects;
mod grading;
mod image;
mod lens_blur;
mod mixer;
mod optics;
mod params;
mod pipeline;
mod white_balance;
#[cfg(all(target_os = "macos", feature = "apple-raw-reference"))]
pub use apple_raw::{SystemRawControls, SystemRawInfo, SystemRawSession};

pub use calibration::CalibrationSettings;
pub use camera_look::CameraLook;
pub use curves::{CurvePoint, CurveSettings, ParametricCurve};
pub use decode::{DecodedRaw, decode_raw};
pub use details::DetailSettings;
pub use grading::{ColorGrade, GradingSettings};
pub use image::LinearImage;
pub use lens_blur::{DepthMap, DepthPoint, DepthStroke, LensBlurSettings};
pub use mixer::{ColorMix, MixerSettings};
pub use optics::{LensProfile, OpticsSettings};
pub use params::{Adjustments, ENGINE_VERSION};
pub use pipeline::{OutputDepth, render_png, write_png};
pub use white_balance::WhiteBalanceCalibration;

/// GPU implementation of the v1 preview pipeline. Kept with its CPU/export
/// counterpart and checked against native reference pixels by the browser test.
pub const PREVIEW_FRAGMENT_SHADER: &str = include_str!("preview.frag");

pub type Result<T> = std::result::Result<T, String>;
