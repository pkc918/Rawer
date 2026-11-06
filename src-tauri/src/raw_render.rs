//! Application adapter: asset lookup, bounded preview cache, IPC and export I/O.
//! Color mathematics and RAW decoding live in the independent rawer-engine crate.
use crate::{library_root, photo_library};
use rawer_engine::{Adjustments, LinearImage, OutputDepth, decode_raw, render_png, write_png};
use serde::Serialize;
use std::{
    collections::VecDeque,
    fs::{self, OpenOptions},
    io::{BufWriter, Write},
    path::Path,
    sync::{Arc, Mutex},
};
use tauri::Manager;

const PREVIEW_EDGE: u32 = 1600;
const CACHE_ENTRIES: usize = 2;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawPreviewInfo {
    engine_version: u32,
    width: u32,
    height: u32,
    preview_width: u32,
    preview_height: u32,
    baseline_path: String,
    camera: String,
    warnings: Vec<String>,
    fragment_shader: &'static str,
    white_balance: Option<rawer_engine::WhiteBalanceCalibration>,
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
    // Retain only the current photo's oriented original. Region changes must
    // never repeat RAW demosaic/decode; other photos keep only small previews.
    detail_source: Option<(String, Arc<LinearImage>)>,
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
            self.cache.push_back(entry);
            return Ok(result);
        }
        let asset = photo_library::load_photo(root, id)?;
        if !asset.is_raw {
            return Err("此显影入口仅支持相机 RAW 文件".into());
        }
        let decoded = decode_raw(Path::new(&asset.original_path))?;
        let preview = Arc::new(decoded.image.preview(PREVIEW_EDGE)?);
        let baseline = root.join("assets").join(id).join("rawer-v1-baseline.png");
        let bytes = render_png(&preview, &Adjustments::default(), OutputDepth::Eight)?;
        // Baseline is replaceable cache, never an original or a saved adjustment.
        fs::write(&baseline, bytes).map_err(|e| e.to_string())?;
        let info = RawPreviewInfo {
            engine_version: rawer_engine::ENGINE_VERSION,
            width: decoded.image.width,
            height: decoded.image.height,
            preview_width: preview.width,
            preview_height: preview.height,
            baseline_path: baseline.to_string_lossy().into_owned(),
            camera: decoded.camera,
            warnings: decoded.warnings,
            fragment_shader: rawer_engine::PREVIEW_FRAGMENT_SHADER,
            white_balance: preview.white_balance.clone(),
        };
        self.detail_source = Some((id.to_owned(), Arc::new(decoded.image)));
        self.cache.push_back(CachedPreview {
            id: id.to_owned(),
            image: preview.clone(),
            info: info.clone(),
        });
        while self.cache.len() > CACHE_ENTRIES {
            self.cache.pop_front();
        }
        Ok((preview, info))
    }

    fn detail_pixels(
        &mut self,
        root: &Path,
        asset_id: &str,
        center_x: f64,
        center_y: f64,
        width: u32,
        height: u32,
    ) -> Result<Vec<u8>, String> {
        let key = format!("{asset_id}:{center_x}:{center_y}:{width}:{height}");
        if let Some((cached, bytes)) = &self.detail
            && cached == &key
        {
            return Ok(bytes.clone());
        }
        if !self
            .detail_source
            .as_ref()
            .is_some_and(|(id, _)| id == asset_id)
        {
            let asset = photo_library::load_photo(root, asset_id)?;
            if !asset.is_raw {
                return Err("此显影入口仅支持相机 RAW 文件".into());
            }
            let decoded = decode_raw(Path::new(&asset.original_path))?;
            self.detail_source = Some((asset_id.to_owned(), Arc::new(decoded.image)));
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
        for pixel in image.pixels {
            for value in pixel {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
        }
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
) -> Result<tauri::ipc::Response, String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        let (image, _) = service
            .lock()
            .map_err(|_| "显影服务不可用")?
            .prepare(&root, &asset_id)?;
        Ok(tauri::ipc::Response::new(preview_pixels(&image)))
    })
    .await
    .map_err(|e| e.to_string())?
}

// RWR1, width/height/channels as u32 LE, then row-major scene-linear Rec.2020
// RGB f32 LE. Transfer once per photo; slider changes stay entirely on the GPU.
fn preview_pixels(image: &LinearImage) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(16 + image.pixels.len() * 12);
    bytes.extend_from_slice(b"RWR1");
    for value in [image.width, image.height, 3] {
        bytes.extend_from_slice(&value.to_le_bytes());
    }
    for pixel in &image.pixels {
        for value in pixel {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
    }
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
            .detail_pixels(root, "sample", 0.0, 0.5, 4, 2)
            .unwrap();
        let right = service
            .detail_pixels(root, "sample", 1.0, 0.5, 4, 2)
            .unwrap();
        assert_ne!(left, right);
        assert_eq!(&right[16..20], &4_u32.to_le_bytes());
        assert_eq!(
            service
                .detail_pixels(root, "sample", 1.0, 0.5, 4, 2)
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
) -> Result<tauri::ipc::Response, String> {
    adjustments.validate()?;
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Mutex<RawRenderService>>();
        let (image, info) = service
            .lock()
            .map_err(|_| "显影服务不可用")?
            .prepare(&root, &asset_id)?;
        let mut adjustments = adjustments;
        if let Some(details) = &mut adjustments.details {
            details.radius = (details.radius * image.width as f32 / info.width as f32).max(0.5);
        }
        render_png(&image, &adjustments, OutputDepth::Eight).map(tauri::ipc::Response::new)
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
    let decoded = decode_raw(Path::new(&asset.original_path))?;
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
    let result = write_png(&decoded.image, adjustments, OutputDepth::Sixteen, &mut out)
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
) -> Result<tauri::ipc::Response, String> {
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
        guard
            .detail_pixels(&root, &asset_id, center_x, center_y, width, height)
            .map(tauri::ipc::Response::new)
    })
    .await
    .map_err(|e| e.to_string())?
}
