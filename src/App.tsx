import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";

function App() {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function sendToAgent() {
    if (!message.trim() || sending) return;

    setSending(true);
    setStatus("");
    setError("");
    try {
      await invoke("send_to_agent", { message });
      setStatus("已发送，请在启动应用的终端查看 Node CLI 输出。");
    } catch (error) {
      setError(String(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="container">
      <h1>Agent CLI Demo</h1>
      <p>输入内容并发送，Node CLI 会打印收到的消息。</p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void sendToAgent();
        }}
      >
        <label htmlFor="agent-message">消息内容</label>
        <textarea
          id="agent-message"
          value={message}
          onChange={(event) => setMessage(event.currentTarget.value)}
          placeholder="输入要发送给 agent 的内容"
          rows={5}
        />
        <button type="submit" disabled={!message.trim() || sending}>
          {sending ? "发送中…" : "发送到 Node CLI"}
        </button>
      </form>

      <p role="status">{status}</p>
      {error && (
        <p className="error" role="alert">
          发送失败：{error}
        </p>
      )}
    </main>
  );
}

export default App;
