import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vite-plus/test";
import { Runner } from "@openai/agents";
import {
  ScriptedModel,
  assistantMessage,
  modelError,
  modelResponder,
} from "@openai/agents/testing";
import type { AgentSendRequest } from "@shared/agent-protocol.ts";
import { AgentConversations } from "@agent/runtime/conversations.ts";
import { serveStdio } from "@agent/ipc/stdio.ts";
import { createAgentHandler } from "@agent/ipc/handler.ts";

function request(overrides: Partial<AgentSendRequest> = {}): AgentSendRequest {
  return {
    type: "send",
    requestId: "one",
    conversationId: "a",
    photoId: "photo-a",
    prompt: "记住我喜欢暖色",
    teachingMode: true,
    model: { providerId: "deepseek", accountId: "account-a", modelId: "model-a" },
    attachments: [],
    ...overrides,
  };
}

function runner(model: ScriptedModel, names: (string | undefined)[] = []) {
  return new Runner({
    modelProvider: {
      getModel: (name) => {
        names.push(name);
        return model;
      },
    },
    tracingDisabled: true,
  });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("Agent answers", () => {
  it("keeps the same Agent and complete history when a new Send changes model and teaching mode", async () => {
    const model = new ScriptedModel([
      [assistantMessage("记住了")],
      [assistantMessage("你喜欢暖色")],
    ]);
    const names: (string | undefined)[] = [];
    const executor = runner(model, names);
    const inbox = new AgentConversations();
    const one = await inbox.answer(request(), executor);
    const agent = inbox.getAgent("a");
    expect(one.text).toBe("记住了");
    const two = await inbox.answer(
      request({
        requestId: "two",
        prompt: "我喜欢什么？",
        teachingMode: false,
        model: { providerId: "openai", accountId: "account-b", modelId: "model-b" },
      }),
      executor,
    );
    expect(two.text).toBe("你喜欢暖色");
    expect(inbox.getAgent("a")).toBe(agent);
    expect(names).toEqual(["model-a", "model-b"]);
    expect(model.calls[0].request.systemInstructions).toContain("教学模式已开启");
    expect(model.calls[1].request.systemInstructions).toContain("教学模式已关闭");
    expect(JSON.stringify(model.calls[1].request.input)).toContain("记住我喜欢暖色");
    expect(JSON.stringify(model.calls[1].request.input)).toContain("记住了");
    expect(JSON.stringify(inbox.getRequests("a"))).not.toContain("apiKey");
  });

  it("queues later parameters without changing an active answer", async () => {
    const entered = deferred();
    const release = deferred();
    const model = new ScriptedModel([
      modelResponder(async () => {
        entered.resolve();
        await release.promise;
        return [assistantMessage("第一轮")];
      }),
      [assistantMessage("第二轮")],
    ]);
    const names: (string | undefined)[] = [];
    const executor = runner(model, names);
    const inbox = new AgentConversations();
    const first = inbox.answer(request(), executor);
    await entered.promise;
    const second = inbox.answer(
      request({
        requestId: "two",
        teachingMode: false,
        model: { providerId: "openai", accountId: "account-b", modelId: "model-b" },
      }),
      executor,
    );
    expect(inbox.getAgent("a")?.model).toBe("model-a");
    expect(inbox.getAgent("a")?.instructions).toContain("教学模式已开启");
    expect(model.calls).toHaveLength(1);
    release.resolve();
    await Promise.all([first, second]);
    expect(names).toEqual(["model-a", "model-b"]);
  });

  it("runs different conversations concurrently without sharing their histories", async () => {
    const entered = deferred();
    const release = deferred();
    const model = new ScriptedModel([
      modelResponder(async () => {
        entered.resolve();
        await release.promise;
        return [assistantMessage("慢回答")];
      }),
      [assistantMessage("快回答")],
    ]);
    const inbox = new AgentConversations();
    const executor = runner(model);
    const first = inbox.answer(request(), executor);
    await entered.promise;
    expect(
      (
        await inbox.answer(
          request({ requestId: "other", conversationId: "b", prompt: "新会话" }),
          executor,
        )
      ).text,
    ).toBe("快回答");
    expect(JSON.stringify(model.calls[1].request.input)).not.toContain("记住我喜欢暖色");
    release.resolve();
    await first;
  });

  it("restores history after failed turns and deduplicates successful requests", async () => {
    const model = new ScriptedModel([
      [assistantMessage("已记住")],
      modelError(new Error("secret-provider-diagnostic")),
      [assistantMessage("继续成功")],
    ]);
    const inbox = new AgentConversations();
    const executor = runner(model);
    const first = request();
    const reply = await inbox.answer(first, executor);
    expect(await inbox.answer(first, executor)).toEqual(reply);
    await expect(
      inbox.answer(request({ requestId: "bad", prompt: "失败的消息" }), executor),
    ).rejects.toThrow();
    expect(
      (await inbox.answer(request({ requestId: "next", prompt: "继续" }), executor)).text,
    ).toBe("继续成功");
    expect(model.calls).toHaveLength(3);
    const history = JSON.stringify(model.calls[2].request.input);
    expect(history).toContain("已记住");
    expect(history).not.toContain("失败的消息");
  });

  it("includes actual text/image attachments in user input and rejects unsupported files before calling a model", async () => {
    const model = new ScriptedModel([[assistantMessage("附件回答")]]);
    const inbox = new AgentConversations();
    const executor = runner(model);
    await inbox.answer(
      request({
        attachments: [
          {
            id: "text",
            name: "notes.txt",
            mimeType: "text/plain",
            byteLength: 5,
            dataBase64: "aGVsbG8=",
          },
          {
            id: "image",
            name: "image.png",
            mimeType: "image/png",
            byteLength: 1,
            dataBase64: "YQ==",
          },
        ],
      }),
      executor,
    );
    expect(JSON.stringify(model.calls[0].request.input)).toContain("hello");
    expect(JSON.stringify(model.calls[0].request.input)).toContain("data:image/png;base64,YQ==");
    await expect(
      inbox.answer(
        request({
          requestId: "pdf",
          attachments: [
            {
              id: "pdf",
              name: "doc.pdf",
              mimeType: "application/pdf",
              byteLength: 1,
              dataBase64: "YQ==",
            },
          ],
        }),
        executor,
      ),
    ).rejects.toThrow("图片和 UTF-8 文本");
    expect(model.calls).toHaveLength(1);
  });

  it("only logs and acknowledges even legacy generate requests without invoking a model", async () => {
    const inbox = new AgentConversations();
    const answer = vi.spyOn(inbox, "answer");
    const logRequest = vi.fn();
    const responses: unknown[] = [];
    const incoming = request({ model: null });
    await serveStdio(
      Readable.from([
        JSON.stringify({
          type: "generate",
          request: incoming,
          connection: { apiKey: "private-key-do-not-echo", baseURL: "https://example.com/v1" },
        }) + "\n",
      ]),
      (response) => responses.push(response),
      createAgentHandler(inbox, logRequest),
    );
    expect(responses).toEqual([
      {
        type: "received",
        requestId: "one",
        conversationId: "a",
        messageCount: 1,
        modelCalls: 0,
      },
    ]);
    expect(answer).not.toHaveBeenCalled();
    expect(logRequest).toHaveBeenCalledExactlyOnceWith(incoming);
    expect(JSON.stringify(logRequest.mock.calls)).not.toContain("private-key-do-not-echo");
  });
});
