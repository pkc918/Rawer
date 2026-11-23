import { Readable } from "node:stream";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { Agent } from "@openai/agents";
import type { AgentSendRequest } from "../../shared/agent-protocol.ts";
import { AgentInbox } from "./inbox.ts";
import { serveStdio } from "./stdio.ts";

function request(overrides: Partial<AgentSendRequest> = {}): AgentSendRequest {
  return {
    type: "send",
    requestId: "request-1",
    conversationId: "conversation-1",
    photoId: "photo-1",
    prompt: "温暖的胶片感",
    model: { providerId: "deepseek", accountId: "account-1", modelId: "model-a" },
    teachingMode: true,
    attachments: [],
    ...overrides,
  };
}

describe("receive-only Agent inbox", () => {
  it("reuses the conversation's Agent while preserving each send's model and teaching snapshot", () => {
    const inbox = new AgentInbox();
    const first = request();
    expect(inbox.receive(first)).toMatchObject({
      requestId: "request-1",
      messageCount: 1,
      modelCalls: 0,
    });
    const agent = inbox.getAgent("conversation-1");
    expect(agent?.model).toBe("model-a");
    expect(agent?.instructions).toContain("教学模式已开启");
    expect(agent?.instructions).not.toContain(first.prompt);
    first.prompt = "之后修改的文字";
    first.model!.modelId = "modified-after-send";
    inbox.receive(
      request({
        requestId: "request-2",
        prompt: "第二条",
        teachingMode: false,
        model: { providerId: "openai", accountId: "account-2", modelId: "model-b" },
      }),
    );
    expect(inbox.getAgent("conversation-1")).toBe(agent);
    expect(agent?.model).toBe("model-b");
    expect(agent?.instructions).toContain("教学模式已关闭");
    expect(agent?.instructions).not.toContain("教学模式已开启");
    const history = inbox.getRequests("conversation-1");
    expect(
      history.map((message) => [message.prompt, message.model?.modelId, message.teachingMode]),
    ).toEqual([
      ["温暖的胶片感", "model-a", true],
      ["第二条", "model-b", false],
    ]);
    history[0].prompt = "外部修改";
    expect(inbox.getRequests("conversation-1")[0].prompt).toBe("温暖的胶片感");
    inbox.receive(request({ requestId: "request-3", conversationId: "conversation-2" }));
    expect(inbox.getAgent("conversation-2")).not.toBe(agent);
    expect(inbox.getRequests("conversation-2")).toHaveLength(1);
    expect(inbox.getAgent("conversation-2")?.instructions).toContain("教学模式已开启");
    expect(agent?.instructions).toContain("教学模式已关闭");
  });

  it("updates the same Agent when returning to automatic selection without changing old snapshots", () => {
    const inbox = new AgentInbox();
    inbox.receive(request());
    const agent = inbox.getAgent("conversation-1");
    inbox.receive(request({ requestId: "automatic", model: null, teachingMode: false }));
    expect(inbox.getAgent("conversation-1")).toBe(agent);
    expect(agent?.model).toBe(Agent.DEFAULT_MODEL_PLACEHOLDER);
    expect(inbox.getRequests("conversation-1")[0].model?.modelId).toBe("model-a");
    expect(inbox.getRequests("conversation-1")[1].model).toBeNull();
    // Redelivering an earlier request must not roll the current Agent's controls back.
    inbox.receive(request());
    expect(agent?.model).toBe(Agent.DEFAULT_MODEL_PLACEHOLDER);
    expect(agent?.instructions).toContain("教学模式已关闭");
    expect(inbox.getRequests("conversation-1")).toHaveLength(2);
  });

  it("deduplicates identical request IDs and rejects reusing them for different contents", () => {
    const inbox = new AgentInbox();
    expect(inbox.receive(request())).toEqual(inbox.receive(request()));
    expect(inbox.getRequests("conversation-1")).toHaveLength(1);
    expect(() => inbox.receive(request({ prompt: "不同内容" }))).toThrow("请求 ID");
  });

  it("receives attachment bytes and rejects empty, corrupted, or execution requests", () => {
    const inbox = new AgentInbox();
    const file = {
      id: "attachment-1",
      name: "reference.txt",
      mimeType: "text/plain",
      byteLength: 5,
      dataBase64: "aGVsbG8=",
    };
    inbox.receive(request({ prompt: "", attachments: [file] }));
    expect(
      Buffer.from(
        inbox.getRequests("conversation-1")[0].attachments[0].dataBase64,
        "base64",
      ).toString(),
    ).toBe("hello");
    expect(() =>
      inbox.receive(request({ requestId: "bad", attachments: [{ ...file, byteLength: 99 }] })),
    ).toThrow("附件内容");
    expect(() => inbox.receive(request({ requestId: "empty", prompt: " " }))).toThrow("不能为空");
    expect(() => inbox.receive({ ...request(), generateAnswer: true })).toThrow();
    expect(() => inbox.receive({ ...request(), apiKey: "must-not-accept-a-secret" })).toThrow();
  });

  it("handles invalid JSON without terminating the receiver or echoing secrets", async () => {
    const responses: unknown[] = [];
    await serveStdio(
      Readable.from([
        "invalid json\n",
        JSON.stringify({ ...request(), apiKey: "must-not-echo-secret" }) + "\n",
        JSON.stringify(request()) + "\n",
      ]),
      (response) => responses.push(response),
    );
    expect(responses).toHaveLength(3);
    expect(responses[2]).toMatchObject({ type: "received", requestId: "request-1", modelCalls: 0 });
    expect(JSON.stringify(responses)).not.toContain("must-not-echo-secret");
  });

  it("runs the actual Node entry point without keys or any fetch calls", async () => {
    const env = { ...process.env };
    delete env.DEEPSEEK_API_KEY;
    delete env.OPENAI_API_KEY;
    delete env.DEEPSEEK_MODEL;
    const blocker = `globalThis.fetch = () => { process.exitCode = 92; throw new Error('Model network calls forbidden'); };`;
    const child = spawn(
      process.execPath,
      [
        "--import",
        `data:text/javascript,${encodeURIComponent(blocker)}`,
        fileURLToPath(new URL("./index.ts", import.meta.url)),
        "--stdio",
      ],
      { env, stdio: ["pipe", "pipe", "pipe"] },
    );
    let output = "";
    let errors = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      errors += chunk;
    });
    child.stdin.end(JSON.stringify(request()) + "\n");
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("close", resolve);
      child.on("error", reject);
    });
    expect(errors).toBe("");
    expect(code).toBe(0);
    expect(JSON.parse(output)).toMatchObject({
      type: "received",
      requestId: "request-1",
      modelCalls: 0,
    });
  });
});
