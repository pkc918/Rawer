mod agent;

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
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            app.manage(Mutex::new(AgentProcess::start()?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![send_to_agent])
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
