mod agent;
mod window;

use agent::AgentProcess;
use std::sync::Mutex;
use tauri::Manager;

#[tauri::command]
fn send_to_agent(
    message: String,
    agent: tauri::State<'_, Mutex<AgentProcess>>,
) -> Result<(), String> {
    if message.trim().is_empty() {
        return Err("Message cannot be empty".into());
    }

    agent
        .lock()
        .map_err(|error| error.to_string())?
        .send(&message)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(window::ZoomState::default())
        .manage(window::StartupState::default())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(main) = app.get_webview_window("main") {
                window::initialize(&main, app.state::<window::ZoomState>().inner())?;
                // Never leave an invisible app if the WebView fails to boot.
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(8));
                    let startup = handle.state::<window::StartupState>();
                    if let Some(main) = handle.get_webview_window("main") {
                        if let Err(error) = window::complete_startup(&main, &startup) {
                            eprintln!("Failed to restore startup window: {error}");
                        }
                    }
                });
            }
            app.manage(Mutex::new(AgentProcess::start()?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            send_to_agent,
            window::set_window_theme,
            window::toggle_window_zoom,
            window::prepare_startup,
            window::finish_startup,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let agent = app.state::<Mutex<AgentProcess>>();
                if let Ok(mut agent) = agent.lock() {
                    agent.stop();
                }
            }
        });
}
