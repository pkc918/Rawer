mod agent;
mod atomic_file;
mod model_settings;
mod provider_models;
mod photo_edits;
mod photo_library;
mod raw_render;
mod window;
mod xmp_edits;

use agent::AgentProcess;
use std::sync::Mutex;
use tauri::Manager;

// Keep paid model calls disabled while provider settings are being introduced.
const ENABLE_AGENT_CALLS: bool = false;

fn library_root(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|path| path.join("photo-library"))
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn import_photo(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<photo_library::StoredPhoto, String> {
    let root = library_root(&app)?;
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .ok_or("缺少图片名称")?;
    let name = percent_encoding::percent_decode_str(name)
        .decode_utf8()
        .map_err(|e| e.to_string())?
        .into_owned();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("缺少图片数据".into());
    };
    let bytes = bytes.clone();
    let reuse = request
        .headers()
        .get("x-reuse-existing")
        .is_some_and(|v| v == "true");
    let project_id = request
        .headers()
        .get("x-project-id")
        .and_then(|v| v.to_str().ok())
        .map(|value| {
            percent_encoding::percent_decode_str(value)
                .decode_utf8_lossy()
                .into_owned()
        })
        .filter(|value| !value.is_empty());
    tauri::async_runtime::spawn_blocking(move || {
        if reuse {
            photo_library::reopen_photo(&root, &name, &bytes)
        } else if let Some(project_id) = project_id {
            photo_library::import_project_photo(&root, &project_id, &name, &bytes)
        } else {
            photo_library::import_photo(&root, &name, &bytes)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn load_photo(
    app: tauri::AppHandle,
    id: String,
) -> Result<photo_library::StoredPhoto, String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || photo_library::load_photo(&root, &id))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn load_workspace(
    app: tauri::AppHandle,
) -> Result<Option<Vec<photo_library::CatalogProject>>, String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || photo_library::load_workspace(&root))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_workspace(
    app: tauri::AppHandle,
    projects: Vec<photo_library::CatalogProject>,
) -> Result<(), String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || photo_library::save_workspace(&root, projects))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PhotoEditSave {
    asset_id: String,
    document: photo_edits::PhotoEditDocument,
}

#[tauri::command]
async fn save_photo_edits(app: tauri::AppHandle, photos: Vec<PhotoEditSave>) -> Result<(), String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        for photo in photos {
            photo_library::save_photo_edits(&root, &photo.asset_id, &photo.document)?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn create_project(
    app: tauri::AppHandle,
    name: String,
) -> Result<photo_library::CatalogProject, String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || photo_library::create_project(&root, &name))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn rename_project(
    app: tauri::AppHandle,
    project_id: String,
    name: String,
) -> Result<photo_library::CatalogProject, String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        photo_library::rename_project(&root, &project_id, &name)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn delete_project(app: tauri::AppHandle, project_id: String) -> Result<(), String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || photo_library::delete_project(&root, &project_id))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn delete_photo(app: tauri::AppHandle, asset_id: String) -> Result<(), String> {
    let root = library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || photo_library::delete_photo(&root, &asset_id))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn send_to_agent(
    message: String,
    agent: tauri::State<'_, Mutex<Option<AgentProcess>>>,
) -> Result<(), String> {
    if message.trim().is_empty() {
        return Err("Message cannot be empty".into());
    }

    agent
        .lock()
        .map_err(|error| error.to_string())?
        .as_mut()
        .ok_or("AI 模型调用已暂时关闭，不会消耗 API 额度")?
        .send(&message)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(window::ZoomState::default())
        .manage(window::StartupState::default())
        .manage(Mutex::new(raw_render::RawRenderService::default()))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(main) = app.get_webview_window("main") {
                window::initialize(&main, app.state::<window::ZoomState>().inner())?;
                // Never leave an invisible app if the WebView fails to boot.
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(8));
                    let startup = handle.state::<window::StartupState>();
                    if let Some(main) = handle.get_webview_window("main")
                        && let Err(error) = window::complete_startup(&main, &startup)
                    {
                        eprintln!("Failed to restore startup window: {error}");
                    }
                });
            }
            let agent = if ENABLE_AGENT_CALLS {
                Some(AgentProcess::start()?)
            } else {
                None
            };
            app.manage(Mutex::new(agent));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            import_photo,
            load_photo,
            load_workspace,
            save_workspace,
            save_photo_edits,
            create_project,
            rename_project,
            delete_project,
            delete_photo,
            send_to_agent,
            model_settings::load_model_provider_statuses,
            model_settings::save_model_provider_key,
            model_settings::delete_model_provider_key,
            model_settings::set_model_provider_enabled,
            model_settings::refresh_model_provider_models,
            raw_render::prepare_raw_photo,
            raw_render::load_raw_preview_pixels,
            raw_render::load_raw_detail_pixels,
            raw_render::render_raw_preview,
            raw_render::export_raw_photo,
            window::set_window_theme,
            window::toggle_window_zoom,
            window::prepare_startup,
            window::finish_startup,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let agent = app.state::<Mutex<Option<AgentProcess>>>();
                if let Ok(mut agent) = agent.lock()
                    && let Some(agent) = agent.as_mut()
                {
                    agent.stop();
                }
            }
        });
}
