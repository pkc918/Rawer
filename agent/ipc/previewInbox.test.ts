import { expect, it, vi } from "vite-plus/test";
import { createPreviewInbox, receivePreviewLine } from "./previewInbox.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";
import type { AgentPreviewRequest, AgentSendRequest } from "@rawer/shared";
const request: AgentSendRequest = {
  type: "send",
  requestId: "r",
  conversationId: "c",
  photoId: "p",
  prompt: "adjust",
  model: null,
  teachingMode: false,
  attachments: [],
};

it("only resolves the exact preview and ignores stale or cross-conversation replies", async () => {
  const events: AgentPreviewRequest[] = [];
  const inbox = createPreviewInbox(request, (event) => events.push(event));
  const pending = inbox.preview({ light: { exposure: 1 } });
  const done = vi.fn();
  void pending.then(done);
  const reply = { ...events[0], type: "preview_result", snapshot: agentPhoto() };
  const { changes: _changes, ...result } = reply;
  for (const patch of [
    { requestId: "other" },
    { conversationId: "other" },
    { photoId: "other" },
    { previewId: "other" },
  ])
    receivePreviewLine(JSON.stringify({ ...result, ...patch }));
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  receivePreviewLine(JSON.stringify(result));
  expect(await pending).toEqual(agentPhoto());
  expect(receivePreviewLine(JSON.stringify(result))).toBe(true);
  inbox.dispose();
});
it("rejects rendering failures and cleans up pending entries", async () => {
  let event!: AgentPreviewRequest;
  const inbox = createPreviewInbox(request, (value) => {
    event = value;
  });
  const pending = inbox.preview({ light: { exposure: 1 } });
  const rejected = expect(pending).rejects.toThrow("Preview unavailable");
  const { changes: _changes, ...fields } = event;
  receivePreviewLine(
    JSON.stringify({ ...fields, type: "preview_result", error: "Preview unavailable" }),
  );
  await rejected;
  inbox.dispose();
});
it("times out and cancels without leaving a pending renderer", async () => {
  vi.useFakeTimers();
  try {
    const inbox = createPreviewInbox(request, () => {});
    const first = inbox.preview({ light: { exposure: 1 } });
    const timeout = expect(first).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(30_000);
    await timeout;
    const second = inbox.preview({ light: { exposure: 2 } });
    const cancelled = expect(second).rejects.toThrow("cancelled");
    inbox.dispose();
    await cancelled;
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
