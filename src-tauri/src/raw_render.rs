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
}

impl RawRenderService {
    pub(crate) fn prepare(
        &mut self,
        root: &Path,
        id: &str,
    ) -> Result<(Arc<LinearImage>, RawPreviewInfo), String> {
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
        let (image, _) = service
            .lock()
            .map_err(|_| "显影服务不可用")?
            .prepare(&root, &asset_id)?;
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
