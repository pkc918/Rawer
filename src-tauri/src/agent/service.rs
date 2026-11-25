use std::sync::Mutex;
use tauri::Manager;

use super::{AgentProcess, protocol::AgentSendRequest, request};

pub(crate) fn send(
    app: &tauri::AppHandle,
    request: AgentSendRequest,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let prepared = request::prepare(request)?;
    let state = app.state::<Mutex<Option<AgentProcess>>>();
    let pending = {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        if process.as_mut().is_none_or(|process| !process.is_alive()) {
            *process = Some(AgentProcess::start().map_err(|error| error.to_string())?);
        }
        process.as_mut().expect("agent started").send(&prepared)?
    };
    // Release the process lock while the model is responding.
    pending.wait(on_event)
}
