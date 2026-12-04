pub mod protocol;
mod request;
pub mod service;

use protocol::{AgentConnection, AgentPreviewResult, AgentSendRequest};
use serde_json::Value;
use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Write},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, Sender},
    },
    time::Duration,
};

type Pending = Arc<Mutex<HashMap<String, Sender<Result<Value, String>>>>>;

fn fail_pending(pending: &Pending, message: &str) {
    if let Ok(mut waiting) = pending.lock() {
        for (_, sender) in waiting.drain() {
            let _ = sender.send(Err(message.to_string()));
        }
    }
}

fn route_response(pending: &Pending, value: Value) {
    if let Some(id) = value.get("requestId").and_then(Value::as_str) {
        let sender = pending.lock().ok().and_then(|mut waiting| {
            if matches!(
                value.get("type").and_then(Value::as_str),
                Some("delta" | "preview")
            ) {
                waiting.get(id).cloned()
            } else {
                waiting.remove(id)
            }
        });
        if let Some(sender) = sender {
            let _ = sender.send(Ok(value));
        }
    } else {
        fail_pending(pending, "Agent 返回了无效的请求标识");
    }
}

pub struct PendingAgentReply {
    request_id: String,
    conversation_id: String,
    receiver: Receiver<Result<Value, String>>,
    pending: Pending,
}

impl PendingAgentReply {
    fn wait_value(&self) -> Result<Value, String> {
        let value = self
            .receiver
            .recv_timeout(Duration::from_secs(180))
            .map_err(|_| "Agent 回答超时或进程已退出，请稍后重试".to_string())??;
        if value.get("type").and_then(Value::as_str) == Some("error") {
            return Err(value
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("生成回答失败")
                .to_string());
        }
        Ok(value)
    }

    pub fn wait(self, on_event: tauri::ipc::Channel<Value>) -> Result<Value, String> {
        loop {
            let reply = self.wait_value()?;
            if reply.get("requestId").and_then(Value::as_str) != Some(&self.request_id)
                || reply.get("conversationId").and_then(Value::as_str)
                    != Some(&self.conversation_id)
            {
                return Err("Agent 响应与请求不匹配".into());
            }
            match reply.get("type").and_then(Value::as_str) {
                Some("preview") => {
                    on_event
                        .send(reply)
                        .map_err(|_| "无法传递 Agent 预览请求")?;
                }
                Some("delta") if reply.get("text").and_then(Value::as_str).is_some() => {
                    on_event.send(reply).map_err(|_| "无法传递 Agent 响应")?;
                }
                Some("completed") => return Ok(reply),
                _ => return Err("Agent 响应格式无效".into()),
            }
        }
    }
}

impl Drop for PendingAgentReply {
    fn drop(&mut self) {
        if let Ok(mut waiting) = self.pending.lock() {
            waiting.remove(&self.request_id);
        }
    }
}

pub struct AgentProcess {
    child: Child,
    stdin: ChildStdin,
    pending: Pending,
    alive: Arc<AtomicBool>,
}

impl AgentProcess {
    pub fn start() -> io::Result<Self> {
        let executable = tauri::utils::platform::current_exe()?;
        let sidecar =
            executable.with_file_name(format!("rawer-agent{}", std::env::consts::EXE_SUFFIX));
        let mut command = Command::new(sidecar);
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|error| {
            io::Error::new(error.kind(), format!("无法启动 Rawer Agent：{error}"))
        })?;
        let stdin = child.stdin.take().expect("agent stdin is piped");
        let stdout = child.stdout.take().expect("agent stdout is piped");
        let pending: Pending = Arc::new(Mutex::new(HashMap::new()));
        let alive = Arc::new(AtomicBool::new(true));
        let reader_pending = pending.clone();
        let reader_alive = alive.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let value = line
                    .ok()
                    .and_then(|line| serde_json::from_str::<Value>(&line).ok());
                match value {
                    Some(value) => route_response(&reader_pending, value),
                    None => break,
                }
            }
            reader_alive.store(false, Ordering::SeqCst);
            fail_pending(&reader_pending, "Agent 连接已断开，请重新发送");
        });
        Ok(Self {
            child,
            stdin,
            pending,
            alive,
        })
    }

    pub fn is_alive(&mut self) -> bool {
        self.alive.load(Ordering::SeqCst) && matches!(self.child.try_wait(), Ok(None))
    }

    fn submit(
        &mut self,
        request: &AgentSendRequest,
        value: Value,
    ) -> Result<PendingAgentReply, String> {
        if !self.is_alive() {
            return Err("Agent 进程已退出，请重新发送".into());
        }
        let (sender, receiver) = mpsc::channel();
        {
            let mut waiting = self.pending.lock().map_err(|_| "Agent 请求队列不可用")?;
            if waiting.contains_key(&request.request_id) {
                return Err("该请求正在处理，请勿重复发送".into());
            }
            waiting.insert(request.request_id.clone(), sender);
        }
        let handle = PendingAgentReply {
            request_id: request.request_id.clone(),
            conversation_id: request.conversation_id.clone(),
            receiver,
            pending: self.pending.clone(),
        };
        let mut data = serde_json::to_vec(&value).map_err(|_| "无法序列化 Agent 请求")?;
        data.push(b'\n');
        self.stdin
            .write_all(&data)
            .and_then(|_| self.stdin.flush())
            .map_err(|_| "无法发送到 Agent，请重新发送".to_string())?;
        Ok(handle)
    }

    pub fn send(
        &mut self,
        request: &AgentSendRequest,
        connection: &AgentConnection,
    ) -> Result<PendingAgentReply, String> {
        let value = serde_json::json!({
            "type": "generate",
            "request": request,
            "connection": connection,
        });
        self.submit(request, value)
    }

    pub fn submit_preview(&mut self, result: &AgentPreviewResult) -> Result<(), String> {
        if !self.is_alive()
            || !self
                .pending
                .lock()
                .map_err(|_| "Agent 请求队列不可用")?
                .contains_key(&result.request_id)
        {
            return Err("Agent 请求已结束".into());
        }
        let mut data = serde_json::to_vec(result).map_err(|_| "无法序列化预览响应")?;
        data.push(b'\n');
        self.stdin
            .write_all(&data)
            .and_then(|_| self.stdin.flush())
            .map_err(|_| "无法发送预览响应".into())
    }

    pub fn stop(&mut self) {
        self.alive.store(false, Ordering::SeqCst);
        fail_pending(&self.pending, "Agent 已停止");
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for AgentProcess {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn routes_out_of_order_results_to_the_correct_pending_request() {
        let pending: Pending = Arc::new(Mutex::new(HashMap::new()));
        let (first_sender, first_receiver) = mpsc::channel();
        let (second_sender, second_receiver) = mpsc::channel();
        pending.lock().unwrap().insert("first".into(), first_sender);
        pending
            .lock()
            .unwrap()
            .insert("second".into(), second_sender);
        route_response(
            &pending,
            json!({"requestId":"second","text":"second answer"}),
        );
        route_response(&pending, json!({"requestId":"first","text":"first answer"}));
        assert_eq!(
            first_receiver.recv().unwrap().unwrap()["text"],
            "first answer"
        );
        assert_eq!(
            second_receiver.recv().unwrap().unwrap()["text"],
            "second answer"
        );
        assert!(pending.lock().unwrap().is_empty());
    }

    #[test]
    fn routes_chunks_until_the_final_response() {
        let pending: Pending = Arc::new(Mutex::new(HashMap::new()));
        let (sender, receiver) = mpsc::channel();
        pending.lock().unwrap().insert("one".into(), sender);
        route_response(
            &pending,
            json!({"type":"delta", "requestId":"one", "text":"a"}),
        );
        route_response(
            &pending,
            json!({"type":"delta", "requestId":"one", "text":"b"}),
        );
        route_response(
            &pending,
            json!({"type":"preview", "requestId":"one", "previewId":"frame-1", "changes":{"light":{"exposure":0.7},"removal":{"dust":true},"maskOperations":[{"kind":"sky","adjustments":{"exposure":-0.5}}]}}),
        );
        assert!(pending.lock().unwrap().contains_key("one"));
        route_response(
            &pending,
            json!({
                "type":"completed", "requestId":"one", "calibrationChanges": {"shadowTint":0,"redSaturation":-20,"blueSaturation":10}, "lensBlurChanges": {"amount":40,"shape":"pentagon","focusNear":10,"focusFar":60}, "opticsChanges": {"distortion":-10,"removeAberration":true,"profileEnabled":false}, "detailChanges": {"sharpening":35,"radius":1.5,"noiseEnabled":false,"masking":0},
                "lightChanges": {"exposure": 0.3},
                "removalChanges": {"dust": true},
                "maskChanges": [{"kind":"sky","adjustments":{"exposure":-0.5}}],
                "colorChanges": {"temperatureKelvin": 5300, "saturation": -10},
                "effectsChanges": {"texture": 15, "grain": 0, "grainSize": 40},
                "curveChanges": {"red": [{"x": 0, "y": 10}, {"x": 255, "y": 245}], "parametric": {"lights": 25}},
                "mixerChanges": {"enabled": false, "red": {"saturation": -30}},
                "gradingChanges": {"enabled":false,"shadows":{"saturation":0},"balance":-20}
            }),
        );
        assert_eq!(receiver.recv().unwrap().unwrap()["text"], "a");
        assert_eq!(receiver.recv().unwrap().unwrap()["text"], "b");
        let preview = receiver.recv().unwrap().unwrap();
        assert_eq!(preview["previewId"], "frame-1");
        assert_eq!(preview["changes"]["removal"], json!({"dust": true}));
        let completed = receiver.recv().unwrap().unwrap();
        assert_eq!(completed["type"], "completed");
        assert_eq!(completed["lightChanges"], json!({"exposure": 0.3}));
        assert_eq!(completed["removalChanges"], json!({"dust": true}));
        assert_eq!(
            completed["maskChanges"],
            json!([{ "kind":"sky","adjustments":{"exposure":-0.5} }])
        );
        assert_eq!(
            preview["changes"]["maskOperations"],
            completed["maskChanges"]
        );
        assert_eq!(
            completed["colorChanges"],
            json!({"temperatureKelvin": 5300, "saturation": -10})
        );
        assert_eq!(
            completed["effectsChanges"],
            json!({"texture": 15, "grain": 0, "grainSize": 40})
        );
        assert_eq!(
            completed["curveChanges"],
            json!({"red": [{"x": 0, "y": 10}, {"x": 255, "y": 245}], "parametric": {"lights": 25}})
        );
        assert_eq!(
            completed["mixerChanges"],
            json!({"enabled": false, "red": {"saturation": -30}})
        );
        assert_eq!(
            completed["gradingChanges"],
            json!({"enabled":false,"shadows":{"saturation":0},"balance":-20})
        );
        assert_eq!(
            completed["detailChanges"],
            json!({"sharpening":35,"radius":1.5,"noiseEnabled":false,"masking":0})
        );
        assert_eq!(
            completed["opticsChanges"],
            json!({"distortion":-10,"removeAberration":true,"profileEnabled":false})
        );
        assert_eq!(
            completed["lensBlurChanges"],
            json!({"amount":40,"shape":"pentagon","focusNear":10,"focusFar":60})
        );
        assert_eq!(
            completed["calibrationChanges"],
            json!({"shadowTint":0,"redSaturation":-20,"blueSaturation":10})
        );
        assert!(pending.lock().unwrap().is_empty());
    }
}
