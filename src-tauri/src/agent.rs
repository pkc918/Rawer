use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, Sender},
    },
    time::Duration,
};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentModelSelection {
    pub provider_id: String,
    pub account_id: String,
    pub model_id: String,
}

// Never derive Debug or return credentials to the WebView.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConnection {
    pub api_key: String,
    #[serde(rename = "baseURL")]
    pub base_url: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentAttachment {
    id: String,
    name: String,
    mime_type: String,
    byte_length: u64,
    data_base64: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentSendRequest {
    #[serde(rename = "type")]
    kind: String,
    request_id: String,
    conversation_id: String,
    photo_id: String,
    prompt: String,
    pub model: Option<AgentModelSelection>,
    teaching_mode: bool,
    attachments: Vec<AgentAttachment>,
}

#[cfg(test)]
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentReceipt {
    request_id: String,
    message_count: u64,
    model_calls: u64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentReply {
    #[serde(rename = "type")]
    kind: String,
    request_id: String,
    conversation_id: String,
    message_count: u64,
    text: String,
    model: AgentModelSelection,
}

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
        let sender = pending
            .lock()
            .ok()
            .and_then(|mut waiting| waiting.remove(id));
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

    pub fn wait(self) -> Result<AgentReply, String> {
        let reply: AgentReply = serde_json::from_value(self.wait_value()?)
            .map_err(|_| "Agent 回答格式无效".to_string())?;
        if reply.kind != "completed"
            || reply.request_id != self.request_id
            || reply.conversation_id != self.conversation_id
            || reply.text.trim().is_empty()
        {
            return Err("Agent 回答与发送内容不匹配".into());
        }
        Ok(reply)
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
        Self::start_command(Command::new("node"))
    }

    fn start_command(mut command: Command) -> io::Result<Self> {
        let entry = Path::new(env!("CARGO_MANIFEST_DIR")).join("../agent/src/index.ts");
        command
            .arg(entry)
            .arg("--stdio")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|error| {
            io::Error::new(
                error.kind(),
                format!("无法启动 Agent：{error}。请安装 Node.js >=22.18，并从终端启动 Tauri。"),
            )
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
        if request.kind != "send"
            || request.request_id.trim().is_empty()
            || request.conversation_id.trim().is_empty()
            || request.photo_id.trim().is_empty()
            || (request.prompt.trim().is_empty() && request.attachments.is_empty())
        {
            return Err("发送内容无效".into());
        }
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

    pub fn generate(
        &mut self,
        request: &AgentSendRequest,
        connection: &AgentConnection,
    ) -> Result<PendingAgentReply, String> {
        self.submit(
            request,
            json!({ "type": "generate", "request": request, "connection": connection }),
        )
    }

    #[cfg(test)]
    fn send(&mut self, request: &AgentSendRequest) -> Result<AgentReceipt, String> {
        let receipt = self.submit(request, serde_json::to_value(request).unwrap())?;
        serde_json::from_value(receipt.wait_value()?)
            .map_err(|_| "Agent 接收确认格式无效".to_string())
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
    fn generates_real_sdk_replies_through_node_with_mock_http_and_keeps_history() {
        // Exercise the real SDK and process transport without any external network or billing.
        let script = r#"
            globalThis.fetch = async (_url, init) => {
                const body = JSON.parse(init.body);
                return new Response(JSON.stringify({
                    id: 'mock-response', object: 'chat.completion', created: 1, model: body.model,
                    choices: [{ index: 0, message: { role: 'assistant', content: body.model + ':' + body.messages.length }, finish_reason: 'stop' }],
                    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
                }), { status: 200, headers: { 'content-type': 'application/json' } });
            };
        "#;
        let mut command = Command::new("node");
        command.arg("--import").arg(format!(
            "data:text/javascript,{}",
            percent_encoding::utf8_percent_encode(script, percent_encoding::NON_ALPHANUMERIC)
        ));
        let mut process = AgentProcess::start_command(command).unwrap();
        let connection = AgentConnection {
            api_key: "test-key".into(),
            base_url: "https://example.com/v1".into(),
        };
        let mut request: AgentSendRequest = serde_json::from_value(json!({
            "type":"send", "requestId":"one", "conversationId":"a", "photoId":"photo-a",
            "prompt":"记住暖色", "model":{"providerId":"deepseek","accountId":"account-a","modelId":"model-a"},
            "teachingMode":true, "attachments":[]
        })).unwrap();
        let one = process
            .generate(&request, &connection)
            .unwrap()
            .wait()
            .unwrap();
        assert_eq!(one.text, "model-a:2");
        request.request_id = "two".into();
        request.prompt = "继续".into();
        request.model.as_mut().unwrap().model_id = "model-b".into();
        request.teaching_mode = false;
        let two = process
            .generate(&request, &connection)
            .unwrap()
            .wait()
            .unwrap();
        assert_eq!(two.text, "model-b:4");
        assert_eq!(two.message_count, 2);
        request.request_id = "three".into();
        request.conversation_id = "b".into();
        let other = process
            .generate(&request, &connection)
            .unwrap()
            .wait()
            .unwrap();
        assert_eq!(other.text, "model-b:2");
    }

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
    fn forwards_snapshots_to_the_real_receive_only_process() {
        let mut process = AgentProcess::start().unwrap();
        let mut request: AgentSendRequest = serde_json::from_value(json!({
            "type": "send", "requestId": "first", "conversationId": "conversation-a", "photoId": "photo-a",
            "prompt": "暖色胶片感", "model": { "providerId": "deepseek", "accountId": "test-account", "modelId": "model-a" },
            "teachingMode": true, "attachments": []
        })).unwrap();
        let first = process.send(&request).unwrap();
        assert_eq!(first.request_id, "first");
        assert_eq!(first.message_count, 1);
        assert_eq!(first.model_calls, 0);
        // Retrying an identical delivery does not enqueue it twice.
        assert_eq!(process.send(&request).unwrap().message_count, 1);
        request.request_id = "second".into();
        request.prompt = "下一条消息".into();
        request.teaching_mode = false;
        request.model = None;
        assert_eq!(process.send(&request).unwrap().message_count, 2);
        request.request_id = "third".into();
        request.conversation_id = "conversation-b".into();
        assert_eq!(process.send(&request).unwrap().message_count, 1);
    }
}
