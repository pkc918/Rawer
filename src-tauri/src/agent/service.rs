use std::sync::Mutex;
use tauri::Manager;

use super::protocol::AgentPreviewResult;
use super::{AgentProcess, protocol::AgentSendRequest, request};

pub(crate) fn submit_preview(
    app: &tauri::AppHandle,
    response: AgentPreviewResult,
) -> Result<(), String> {
    let response = request::prepare_preview(response)?;
    let state = app.state::<Mutex<Option<AgentProcess>>>();
    let mut process = state.lock().map_err(|_| "Agent 请求队列不可用")?;
    process
        .as_mut()
        .ok_or("Agent 请求已结束")?
        .submit_preview(&response)
}

pub(crate) fn send(
    app: &tauri::AppHandle,
    request: AgentSendRequest,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let mut prepared = request::prepare(request)?;
    let (model, connection) =
        crate::model_settings::resolve_agent_model(app, prepared.model.as_ref())?;
    prepared.model = Some(model);
    let state = app.state::<Mutex<Option<AgentProcess>>>();
    let pending = {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        if process.as_mut().is_none_or(|process| !process.is_alive()) {
            *process = Some(AgentProcess::start().map_err(|error| error.to_string())?);
        }
        process
            .as_mut()
            .expect("agent started")
            .send(&prepared, &connection)?
    };
    // Release the process lock while the model is responding.
    pending.wait(on_event)
}
