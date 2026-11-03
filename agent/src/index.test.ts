import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

const entry = fileURLToPath(new URL("./index.ts", import.meta.url));

describe("agent stdio", () => {
  it("prints multiple messages with Unicode and embedded newlines, then exits on EOF", () => {
    const messages = ["来自页面的消息", "first line\nsecond line", 'quotes: "hello" \\'];
    const result = spawnSync(process.execPath, [entry, "--stdio"], {
      input: messages.map((message) => JSON.stringify(message)).join("\n") + "\n",
      encoding: "utf8",
      timeout: 10_000,
    });

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    for (const message of messages) {
      expect(result.stdout).toContain(`[agent] Received: ${message}\n`);
    }
  });

  it("reports malformed input and continues to process the next message", () => {
    const result = spawnSync(process.execPath, [entry, "--stdio"], {
      input: 'invalid json\n42\n"still running"\n',
      encoding: "utf8",
      timeout: 10_000,
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain("[agent] Invalid message:");
    expect(result.stdout).toContain("[agent] Received: still running");
  });
});
