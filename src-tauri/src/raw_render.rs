//! Application adapter: asset lookup, bounded preview cache, IPC and export I/O.
//! Color mathematics and RAW decoding live in the independent rawer-engine crate.
use crate::{
    export_metadata, library_root,
    photo_export::{self, ExportOptions, PhotoFormat},
    photo_library::{self, LibraryRoot},
};
#[cfg(test)]
use rawer_engine::write_source_png;
use rawer_engine::{
    Adjustments, LinearImage, OutputDepth, decode_raw, write_export_png, write_export_png_sized,
    write_png,
};
use serde::Serialize;
use std::{
    collections::VecDeque,
    io::Write,
    path::Path,
    sync::{Arc, Mutex},
};
use tauri::Manager;

// Full-resolution editing shares one immutable decoded source with the detail
// inspector. Bound recent originals by both count and bytes, never by resampling.
const CACHE_ENTRIES: usize = 2;
const CACHE_BYTES: usize = 768 * 1024 * 1024;

fn write_current_view(
    image: &LinearImage,
    adjustments: &Adjustments,
    depth: OutputDepth,
    out: impl Write,
) -> Result<(), String> {
    write_png(image, adjustments, depth, out)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawPreviewInfo {
    engine_version: u32,
    width: u32,
    height: u32,
    preview_width: u32,
    preview_height: u32,
    camera: String,
    warnings: Vec<String>,
    fragment_shader: &'static str,
    system_rendered: bool,
    base_developed: bool,
    raw_parameters: Option<rawer_engine::RawParameters>,
    white_balance: Option<rawer_engine::WhiteBalanceInput>,
}

struct CachedPreview {
    id: String,
    image: Arc<LinearImage>,
    info: RawPreviewInfo,
}

#[derive(Default)]
pub struct RawRenderService {
    cache: VecDeque<CachedPreview>,
    detail: Option<(String, Vec<u8>)>,
    // Shares the current photo's full-resolution editing source, without a copy.
    detail_source: Option<(String, Arc<LinearImage>)>,
}

impl RawRenderService {
    pub(crate) fn prepare(
        &mut self,
        root: &LibraryRoot,
        id: &str,
    ) -> Result<(Arc<LinearImage>, RawPreviewInfo), String> {
        if self
            .detail_source
            .as_ref()
            .is_some_and(|(cached, _)| cached != id)
        {
            self.detail_source = None;
            self.detail = None;
        }
        if let Some(index) = self.cache.iter().position(|p| p.id == id) {
            let entry = self.cache.remove(index).ok_or("预览缓存失效")?;
            let result = (entry.image.clone(), entry.info.clone());
            self.detail_source = Some((id.to_owned(), entry.image.clone()));
            self.cache.push_back(entry);
            return Ok(result);
        }
        let asset = photo_library::load_photo(root, id)?;
        if !asset.is_raw {
            return Err("此显影入口仅支持相机 RAW 文件".into());
        }
        let decoded = decode_raw(Path::new(&asset.original_path))?;
        let (image, camera, warnings) = (decoded.image, decoded.camera, decoded.warnings);
        let preview = Arc::new(image);
        let info = RawPreviewInfo {
            engine_version: rawer_engine::ENGINE_VERSION,
            width: preview.width,
            height: preview.height,
            preview_width: preview.width,
            preview_height: preview.height,
            camera,
            warnings,
            fragment_shader: rawer_engine::PREVIEW_FRAGMENT_SHADER,
            system_rendered: preview.system_rendered,
            base_developed: preview.base_developed,
            raw_parameters: preview.raw_parameters.clone(),
            white_balance: preview.white_balance.clone(),
        };
        self.detail_source = Some((id.to_owned(), preview.clone()));
        self.cache.push_back(CachedPreview {
            id: id.to_owned(),
            image: preview.clone(),
            info: info.clone(),
        });
        while self.cache.len() > 1
            && (self.cache.len() > CACHE_ENTRIES
                || self
                    .cache
                    .iter()
                    .map(|entry| entry.image.pixels.len() * std::mem::size_of::<[f32; 3]>())
                    .sum::<usize>()
                    > CACHE_BYTES)
        {
            self.cache.pop_front();
        }
        Ok((preview, info))
    }

    pub(crate) fn working_image(
        &mut self,
        root: &LibraryRoot,
        id: &str,
        adjustments: &Adjustments,
    ) -> Result<Arc<LinearImage>, String> {
        adjustments.validate()?;
        let (image, _) = self.prepare(root, id)?;
        Ok(image)
    }

    fn detail_pixels(
        &mut self,
        root: &LibraryRoot,
        asset_id: &str,
        center_x: f64,
        center_y: f64,
        width: u32,
        height: u32,
        adjustments: &Adjustments,
    ) -> Result<Vec<u8>, String> {
        adjustments.validate()?;
        let key = format!("{asset_id}:{center_x}:{center_y}:{width}:{height}");
        if let Some((cached, bytes)) = &self.detail
            && cached == &key
        {
            return Ok(bytes.clone());
        }
        if self
            .detail_source
            .as_ref()
            .is_none_or(|(id, _)| id != asset_id)
        {
            let image = self.working_image(root, asset_id, adjustments)?;
            self.detail_source = Some((asset_id.to_owned(), image));
        }
        let source = &self.detail_source.as_ref().ok_or("原片缓存失效")?.1;
        let full_size = [source.width, source.height];
        let (image, x, y) = source.region(center_x, center_y, width, height)?;
        let mut bytes = Vec::with_capacity(32 + image.pixels.len() * 12);
        bytes.extend_from_slice(b"RWD1");
        for value in [
            image.width,
            image.height,
            3,
            x,
            y,
            full_size[0],
            full_size[1],
        ] {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        image.append_rgb_f32_le(&mut bytes);
        self.detail = Some((key, bytes.clone()));
        Ok(bytes)
    }
}

// One mutex serializes expensive decodes/exports and prevents duplicate decode
// work across simultaneous commands. All work is on Tauri's blocking pool.
#[tauri::command]
pub async fn prepare_raw_photo(
    app: tauri::AppHandle,
    asset_id: String,
) -> Result<RawPreviewInfo, String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        service
            .lock()
            .map_err(|_| "显影服务不可用")?
            .prepare(&root, &asset_id)
            .map(|(_, info)| info)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn load_raw_preview_pixels(
    app: tauri::AppHandle,
    asset_id: String,
    on_pixels: tauri::ipc::Channel<tauri::ipc::Response>,
    adjustments: Option<Adjustments>,
) -> Result<(), String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        let image = service
            .lock()
            .map_err(|_| "显影服务不可用")?
            .working_image(&root, &asset_id, &adjustments.unwrap_or_default())?;
        on_pixels
            .send(tauri::ipc::Response::new(preview_pixels(&image)))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

// RWR1, width/height/channels as u32 LE, then row-major scene-linear Rec.2020
// RGB f32 LE. system_rendered in the accompanying metadata identifies whether
// primary RAW edits and the system view have already been applied.
fn preview_pixels(image: &LinearImage) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(16 + image.pixels.len() * 12);
    bytes.extend_from_slice(b"RWR1");
    for value in [image.width, image.height, 3] {
        bytes.extend_from_slice(&value.to_le_bytes());
    }
    image.append_rgb_f32_le(&mut bytes);
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_png_and_jpeg_with_the_selected_encoder() {
        let image = LinearImage::new(3, 2, vec![[0.4, 0.3, 0.2]; 6]).unwrap();
        let adjustments = Adjustments::default();
        for (format, expected, color) in [
            (
                PhotoFormat::Png,
                image::ImageFormat::Png,
                image::ColorType::Rgb16,
            ),
            (
                PhotoFormat::Jpeg,
                image::ImageFormat::Jpeg,
                image::ColorType::Rgb8,
            ),
        ] {
            let mut bytes = Vec::new();
            write_rendered_export(&image, &adjustments, format, None, &mut bytes).unwrap();
            assert_eq!(image::guess_format(&bytes).unwrap(), expected);
            let rendered = image::load_from_memory(&bytes).unwrap();
            assert_eq!((rendered.width(), rendered.height()), (3, 2));
            assert_eq!(rendered.color(), color);
        }
    }

    #[test]
    fn user_adjustments_change_output_without_mutating_source() {
        let image =
            LinearImage::new(3, 1, vec![[0.18; 3], [-0.1, 0.4, 2.0], [0.2, 0.1, 0.3]]).unwrap();
        let source = image.pixels.clone();
        let settings = Adjustments {
            exposure: 3.0,
            contrast: 90.0,
            saturation: -100.0,
            texture: 80.0,
            clarity: 80.0,
            grain: 100.0,
            details: Some(rawer_engine::DetailSettings {
                sharpening: 100.0,
                luminance_noise: 70.0,
                ..Default::default()
            }),
            optics: Some(rawer_engine::OpticsSettings {
                vignette: 80.0,
                ..Default::default()
            }),
            lens_blur: Some(rawer_engine::LensBlurSettings {
                enabled: true,
                amount: 100.0,
                ..Default::default()
            }),
            ..Default::default()
        };
        let mut baseline = Vec::new();
        write_source_png(&image, OutputDepth::Sixteen, &mut baseline).unwrap();
        let mut edited = Vec::new();
        write_current_view(&image, &settings, OutputDepth::Sixteen, &mut edited).unwrap();
        assert_ne!(baseline, edited);
        assert_eq!(image.pixels, source);
        assert_eq!(settings.exposure, 3.0);
    }

    #[test]
    fn detail_moves_reuse_one_decoded_original_without_reopening_the_asset() {
        let original =
            Arc::new(LinearImage::new(8, 4, (0..32).map(|i| [i as f32; 3]).collect()).unwrap());
        let mut service = RawRenderService {
            detail_source: Some(("sample".into(), original.clone())),
            ..Default::default()
        };
        // This path deliberately does not contain a library or RAW file.
        let root = LibraryRoot::new("/nonexistent-rawer-detail-cache-test".into());
        let left = service
            .detail_pixels(&root, "sample", 0.0, 0.5, 4, 2, &Adjustments::default())
            .unwrap();
        let right = service
            .detail_pixels(&root, "sample", 1.0, 0.5, 4, 2, &Adjustments::default())
            .unwrap();
        assert_ne!(left, right);
        assert_eq!(&right[16..20], &4_u32.to_le_bytes());
        assert_eq!(
            service
                .detail_pixels(&root, "sample", 1.0, 0.5, 4, 2, &Adjustments::default())
                .unwrap(),
            right
        );
        assert!(Arc::ptr_eq(
            &original,
            &service.detail_source.as_ref().unwrap().1
        ));
    }

    #[test]
    fn gpu_preview_transport_preserves_linear_hdr_and_channel_order() {
        let image = LinearImage::new(2, 1, vec![[-0.25, 0.0, 0.5], [1.0, 4.0, 16.0]]).unwrap();
        let bytes = preview_pixels(&image);
        assert_eq!(&bytes[..4], b"RWR1");
        assert_eq!(&bytes[4..8], &2_u32.to_le_bytes());
        assert_eq!(&bytes[8..12], &1_u32.to_le_bytes());
        assert_eq!(&bytes[12..16], &3_u32.to_le_bytes());
        let pixels: Vec<_> = bytes[16..]
            .chunks_exact(4)
            .map(|value| f32::from_le_bytes(value.try_into().unwrap()))
            .collect();
        assert_eq!(pixels, [-0.25, 0.0, 0.5, 1.0, 4.0, 16.0]);
    }
}

#[tauri::command]
pub async fn render_raw_preview(
    app: tauri::AppHandle,
    asset_id: String,
    adjustments: Adjustments,
    on_pixels: tauri::ipc::Channel<tauri::ipc::Response>,
) -> Result<(), String> {
    adjustments.validate()?;
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        let image = service
            .lock()
            .map_err(|_| "显影服务不可用")?
            .working_image(&root, &asset_id, &adjustments)?;
        let mut bytes = Vec::new();
        write_current_view(&image, &adjustments, OutputDepth::Sixteen, &mut bytes)?;
        on_pixels
            .send(tauri::ipc::Response::new(bytes))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn export_raw_photo(
    app: tauri::AppHandle,
    asset_id: String,
    adjustments: Adjustments,
    options: ExportOptions,
) -> Result<String, String> {
    adjustments.validate()?;
    let root = library_root(&app)?;
    let output = options.output_directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        let _guard = service.lock().map_err(|_| "显影服务不可用")?;
        let asset = photo_library::load_photo(&root, &asset_id)?;
        if !asset.is_raw {
            return Err("此显影入口仅支持相机 RAW 文件".into());
        }
        let image = decode_raw(Path::new(&asset.original_path))?.image;
        let image_size = options.image_size.map(|size| (size.width, size.height));
        let metadata = options.metadata.as_ref();
        photo_export::write_export(&output, &options.file_name, options.format, |out| {
            let mut bytes = Vec::new();
            write_rendered_export(&image, &adjustments, options.format, image_size, &mut bytes)?;
            let bytes = match metadata {
                Some(metadata) => export_metadata::embed(bytes, options.format, metadata)?,
                None => bytes,
            };
            out.write_all(&bytes).map_err(|error| error.to_string())
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn write_rendered_export(
    image: &LinearImage,
    adjustments: &Adjustments,
    format: PhotoFormat,
    image_size: Option<(u32, u32)>,
    output: impl Write,
) -> Result<(), String> {
    match format {
        PhotoFormat::Png => {
            write_adjusted_png(image, adjustments, OutputDepth::Sixteen, image_size, output)
        }
        PhotoFormat::Jpeg => {
            let mut png = Vec::new();
            write_adjusted_png(image, adjustments, OutputDepth::Eight, image_size, &mut png)?;
            let rendered = image::load_from_memory_with_format(&png, image::ImageFormat::Png)
                .map_err(|error| error.to_string())?;
            drop(png);
            let rgb = rendered.into_rgb8();
            image::codecs::jpeg::JpegEncoder::new_with_quality(output, 92)
                .encode_image(&rgb)
                .map_err(|error| error.to_string())
        }
    }
}

fn write_adjusted_png(
    image: &LinearImage,
    adjustments: &Adjustments,
    depth: OutputDepth,
    image_size: Option<(u32, u32)>,
    output: impl Write,
) -> Result<(), String> {
    match image_size {
        Some(size) => write_export_png_sized(image, adjustments, depth, size, output),
        None => write_export_png(image, adjustments, depth, output),
    }
}

#[tauri::command]
pub async fn load_raw_detail_pixels(
    app: tauri::AppHandle,
    asset_id: String,
    center_x: f64,
    center_y: f64,
    width: u32,
    height: u32,
    on_pixels: tauri::ipc::Channel<tauri::ipc::Response>,
    adjustments: Option<Adjustments>,
) -> Result<(), String> {
    // Reject malformed requests before any decode or cache lookup.
    if !center_x.is_finite()
        || !center_y.is_finite()
        || !(0.0..=1.0).contains(&center_x)
        || !(0.0..=1.0).contains(&center_y)
        || width == 0
        || height == 0
        || width > 1024
        || height > 1024
    {
        return Err("无效的原尺寸预览区域".into());
    }
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        let mut guard = service.lock().map_err(|_| "显影服务不可用")?;
        let bytes = guard.detail_pixels(
            &root,
            &asset_id,
            center_x,
            center_y,
            width,
            height,
            &adjustments.unwrap_or_default(),
        )?;
        on_pixels
            .send(tauri::ipc::Response::new(bytes))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
