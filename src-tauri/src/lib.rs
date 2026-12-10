mod agent;
mod atomic_file;
mod directory_settings;
mod export_metadata;
mod model_settings;
mod photo_edits;
mod photo_export;
mod photo_library;
mod provider_models;
mod raw_render;
mod window;
mod xmp_edits;

use agent::{AgentProcess, protocol::AgentSendRequest};
use directory_settings::library_root;
use std::sync::Mutex;
use tauri::Manager;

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
    let photo = tauri::async_runtime::spawn_blocking(move || {
        if reuse {
            photo_library::reopen_photo(&root, &name, &bytes)
        } else if let Some(project_id) = project_id {
            photo_library::import_project_photo(&root, &project_id, &name, &bytes)
        } else {
            photo_library::import_photo(&root, &name, &bytes)
        }
    })
    .await
    .map_err(|e| e.to_string())??;
    allow_photo_preview(&app, photo)
}

#[tauri::command]
async fn load_photo(
    app: tauri::AppHandle,
    id: String,
) -> Result<photo_library::StoredPhoto, String> {
    let root = library_root(&app)?;
    let photo = tauri::async_runtime::spawn_blocking(move || photo_library::load_photo(&root, &id))
        .await
        .map_err(|e| e.to_string())??;
    allow_photo_preview(&app, photo)
}

fn allow_photo_preview(
    app: &tauri::AppHandle,
    mut photo: photo_library::StoredPhoto,
) -> Result<photo_library::StoredPhoto, String> {
    if let Some(path) = &mut photo.preview_path {
        // The asset protocol rejects parent components even when the OS can open the file.
        if std::path::Path::new(path.as_str())
            .components()
            .any(|part| part == std::path::Component::ParentDir)
        {
            *path = std::fs::canonicalize(path.as_str())
                .map_err(|error| error.to_string())?
                .to_string_lossy()
                .into_owned();
        }
        let scope = app.asset_protocol_scope();
        if !scope.is_allowed(path.as_str()) {
            let resolved =
                std::fs::canonicalize(path.as_str()).map_err(|error| error.to_string())?;
            let library = library_root(app)?
                .asset_directory()
                .canonicalize()
                .map_err(|error| error.to_string())?;
            if !resolved.starts_with(library) {
                return Err("图片预览不在项目存储目录内".into());
            }
            scope
                .allow_file(resolved)
                .map_err(|error| error.to_string())?;
        }
    }
    Ok(photo)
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
async fn send_to_agent(
    app: tauri::AppHandle,
    request: AgentSendRequest,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || agent::service::send(&app, request, on_event))
        .await
        .map_err(|_| "发送到 Agent 失败".to_string())?
}

#[tauri::command]
fn submit_agent_preview(
    app: tauri::AppHandle,
    response: agent::protocol::AgentPreviewResult,
) -> Result<(), String> {
    agent::service::submit_preview(&app, response)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(window::ZoomState::default())
        .manage(window::StartupState::default())
        .manage(Mutex::new(raw_render::RawRenderService::default()))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(Mutex::new(directory_settings::DirectorySettings::load(
                app.handle(),
            )?));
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
            // Start the Agent lazily on Send; only native code reads the selected credential.
            app.manage(Mutex::new(None::<AgentProcess>));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            directory_settings::get_directory_settings,
            directory_settings::choose_directory_setting,
            photo_export::choose_export_directory,
            photo_export::export_bitmap_photo,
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
            submit_agent_preview,
            model_settings::load_model_provider_statuses,
            model_settings::preview_model_provider_models,
            model_settings::preview_custom_model_provider_models,
            model_settings::save_model_provider_key,
            model_settings::save_custom_model_provider,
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
            window::set_window_controls_hidden,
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
