//! Tauri-independent RAW development. See docs/color-engine.md for the v1 contract.
mod color;
mod decode;
mod image;
mod params;
mod pipeline;

pub use decode::{DecodedRaw, decode_raw};
pub use image::LinearImage;
pub use params::{Adjustments, ENGINE_VERSION};
pub use pipeline::{OutputDepth, render_png, write_png};

pub type Result<T> = std::result::Result<T, String>;
