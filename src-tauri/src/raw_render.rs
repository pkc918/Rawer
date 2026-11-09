//! Application adapter: asset lookup, bounded preview cache, IPC and export I/O.
//! Color mathematics and RAW decoding live in the independent rawer-engine crate.
use crate::{library_root, photo_library};
use rawer_engine::{Adjustments, LinearImage, OutputDepth, decode_raw, render_png, write_png};
#[cfg(all(test, target_os = "macos", feature = "apple-raw-reference"))]
use rawer_engine::{SystemRawControls, SystemRawSession};
use serde::Serialize;
use std::{
    collections::VecDeque,
    fs::{self, OpenOptions},
    io::{BufWriter, Write},
    path::Path,
    sync::{Arc, Mutex},
};
use tauri::Manager;

// Full-resolution editing shares one immutable decoded source with the detail
// inspector. Bound recent originals by both count and bytes, never by resampling.
const CACHE_ENTRIES: usize = 2;
const CACHE_BYTES: usize = 768 * 1024 * 1024;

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
    white_balance: Option<serde_json::Value>,
    system_rendered: bool,
    camera_look: Option<rawer_engine::CameraLook>,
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
    #[cfg(all(test, target_os = "macos", feature = "apple-raw-reference"))]
    system: Option<(String, SystemRawSession, SystemRawControls)>,
}

impl RawRenderService {
    pub(crate) fn prepare(
        &mut self,
        root: &Path,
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
        #[cfg(all(test, target_os = "macos", feature = "apple-raw-reference"))]
        let system_image = {
            self.cache.clear();
            self.system = None;
            match SystemRawSession::open(Path::new(&asset.original_path)) {
                Ok(mut session) => {
                    let image = session.render(&Adjustments::default())?;
                    let temperature = session.info.temperature;
                    let balance = serde_json::json!({
                        "source": "system",
                        "asShotTemperatureKelvin": temperature,
                        "legacyTemperatures": (-100..=100).map(|v|
                            (temperature * 2.0_f32.powf(v as f32 / 200.0)).clamp(2000.0, 50000.0)
                        ).collect::<Vec<_>>()
                    });
                    self.system = Some((id.to_owned(), session, SystemRawControls::default()));
                    Some((image, balance))
                }
                Err(_) => None,
            }
        };
        #[cfg(not(all(test, target_os = "macos", feature = "apple-raw-reference")))]
        let system_image: Option<(LinearImage, serde_json::Value)> = None;
        let (image, camera, warnings, white_balance) = if let Some((image, balance)) = system_image
        {
            (
                image,
                format!(
                    "{} {}",
                    asset.metadata.make.as_deref().unwrap_or(""),
                    asset.metadata.model.as_deref().unwrap_or("")
                ),
                Vec::new(),
                Some(balance),
            )
        } else {
            let decoded = decode_raw(Path::new(&asset.original_path))?;
            let balance = decoded
                .image
                .white_balance
                .as_ref()
                .map(serde_json::to_value)
                .transpose()
                .map_err(|e| e.to_string())?;
            (decoded.image, decoded.camera, decoded.warnings, balance)
        };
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
            white_balance,
            system_rendered: preview.system_rendered,
            camera_look: preview.camera_look.clone(),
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
        root: &Path,
        id: &str,
        adjustments: &Adjustments,
    ) -> Result<Arc<LinearImage>, String> {
        adjustments.validate()?;
        let (image, _) = self.prepare(root, id)?;
        #[cfg(all(test, target_os = "macos", feature = "apple-raw-reference"))]
        if let Some((cached_id, session, previous)) = &mut self.system {
            let controls = SystemRawControls::from(adjustments);
            if cached_id == id && *previous != controls {
                let image = Arc::new(session.render(adjustments)?);
                *previous = controls;
                if let Some(cached) = self.cache.iter_mut().find(|entry| entry.id == id) {
                    cached.image = image.clone();
                }
                self.detail_source = Some((id.to_owned(), image.clone()));
                self.detail = None;
                return Ok(image);
            }
        }
        Ok(image)
    }

    fn detail_pixels(
        &mut self,
        root: &Path,
        asset_id: &str,
        center_x: f64,
        center_y: f64,
        width: u32,
        height: u32,
        adjustments: &Adjustments,
    ) -> Result<Vec<u8>, String> {
        adjustments.validate()?;
        #[cfg(all(test, target_os = "macos", feature = "apple-raw-reference"))]
        if self.system.as_ref().is_some_and(|(id, _, previous)| {
            id == asset_id && *previous != SystemRawControls::from(adjustments)
        }) {
            self.working_image(root, asset_id, adjustments)?;
        }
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
    fn detail_moves_reuse_one_decoded_original_without_reopening_the_asset() {
        let original =
            Arc::new(LinearImage::new(8, 4, (0..32).map(|i| [i as f32; 3]).collect()).unwrap());
        let mut service = RawRenderService {
            detail_source: Some(("sample".into(), original.clone())),
            ..Default::default()
        };
        // This path deliberately does not contain a library or RAW file.
        let root = Path::new("/nonexistent-rawer-detail-cache-test");
        let left = service
            .detail_pixels(root, "sample", 0.0, 0.5, 4, 2, &Adjustments::default())
            .unwrap();
        let right = service
            .detail_pixels(root, "sample", 1.0, 0.5, 4, 2, &Adjustments::default())
            .unwrap();
        assert_ne!(left, right);
        assert_eq!(&right[16..20], &4_u32.to_le_bytes());
        assert_eq!(
            service
                .detail_pixels(root, "sample", 1.0, 0.5, 4, 2, &Adjustments::default())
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
        let bytes = render_png(&image, &adjustments, OutputDepth::Sixteen)?;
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
) -> Result<String, String> {
    adjustments.validate()?;
    let root = library_root(&app)?;
    let output = app
        .path()
        .picture_dir()
        .map_err(|e| e.to_string())?
        .join("Rawer");
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        let _guard = service.lock().map_err(|_| "显影服务不可用")?;
        export_to(&root, &asset_id, &adjustments, &output)
    })
    .await
    .map_err(|e| e.to_string())?
}

pub(crate) fn export_to(
    root: &Path,
    id: &str,
    adjustments: &Adjustments,
    output: &Path,
) -> Result<String, String> {
    adjustments.validate()?;
    let asset = photo_library::load_photo(root, id)?;
    if !asset.is_raw {
        return Err("此显影入口仅支持相机 RAW 文件".into());
    }
    #[cfg(all(test, target_os = "macos", feature = "apple-raw-reference"))]
    let image = match SystemRawSession::open(Path::new(&asset.original_path)) {
        Ok(mut session) => session.render(adjustments)?,
        Err(_) => decode_raw(Path::new(&asset.original_path))?.image,
    };
    #[cfg(not(all(test, target_os = "macos", feature = "apple-raw-reference")))]
    let image = decode_raw(Path::new(&asset.original_path))?.image;
    fs::create_dir_all(output).map_err(|e| e.to_string())?;
    let name = Path::new(&asset.name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("photo")
        .chars()
        .map(|c| {
            if c.is_control() || "/\\:".contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect::<String>();
    let path = output.join(format!("{name}-edited-{}.png", uuid::Uuid::new_v4()));
    let file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    let mut out = BufWriter::new(file);
    let result = write_png(&image, adjustments, OutputDepth::Sixteen, &mut out)
        .and_then(|()| out.flush().map_err(|e| e.to_string()));
    drop(out);
    if let Err(e) = result {
        let _ = fs::remove_file(&path);
        return Err(e);
    }
    Ok(path.to_string_lossy().into_owned())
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
