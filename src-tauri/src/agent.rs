use std::{
    io::{self, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
};

pub struct AgentProcess {
    child: Child,
    stdin: ChildStdin,
}

impl AgentProcess {
    pub fn start() -> io::Result<Self> {
        // This local demo uses the developer's Node installation and TS source.
        let entry = Path::new(env!("CARGO_MANIFEST_DIR")).join("../agent/src/index.ts");
        let mut command = Command::new("node");
        command
            .arg(entry)
            .arg("--stdio")
            .stdin(Stdio::piped())
            .stdout(Stdio::inherit())
            .stderr(Stdio::inherit());

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }

        let mut child = command.spawn().map_err(|error| {
            io::Error::new(
                error.kind(),
                format!("Could not start agent: {error}. Install Node.js >=22.18 and run Tauri from a terminal."),
            )
        })?;
        let stdin = child.stdin.take().expect("agent stdin is piped");
        Ok(Self { child, stdin })
    }

    pub fn send(&mut self, message: &str) -> Result<(), String> {
        if let Some(status) = self.child.try_wait().map_err(|error| error.to_string())? {
            return Err(format!("Agent has exited ({status}). Restart the app."));
        }

        let mut data = serde_json::to_vec(message).map_err(|error| error.to_string())?;
        data.push(b'\n');
        self.stdin
            .write_all(&data)
            .and_then(|_| self.stdin.flush())
            .map_err(|error| format!("Could not send message to agent: {error}"))
    }

    pub fn stop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for AgentProcess {
    fn drop(&mut self) {
        self.stop();
    }
}
