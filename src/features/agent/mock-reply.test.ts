import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createMockReplySender, type MockReplyUpdate } from "@/features/agent/mock-reply";

afterEach(() => vi.useRealTimers());

describe("mock reply streaming", () => {
  it("streams growing Markdown and marks only the complete answer as final", async () => {
    vi.useFakeTimers();
    const sender = createMockReplySender();
    const updates: MockReplyUpdate[] = [];
    const result = sender.send({ conversationId: "one", teachingMode: false }, (update) =>
      updates.push(update),
    );

    await vi.advanceTimersByTimeAsync(64);
    expect(updates.length).toBeGreaterThan(1);
    expect(updates[updates.length - 1]?.final).toBe(false);
    await vi.runAllTimersAsync();
    await result;

    for (let index = 1; index < updates.length; index++) {
      expect(updates[index].text.startsWith(updates[index - 1].text)).toBe(true);
      expect(updates[index].text.length).toBeGreaterThan(updates[index - 1].text.length);
    }
    expect(updates.filter((update) => update.final)).toHaveLength(1);
    expect(updates[updates.length - 1]).toMatchObject({ final: true });
    expect(updates[updates.length - 1]?.text).toContain("| 参数 | 建议值 |");
    expect(updates[updates.length - 1]?.text).toContain('```json\n{\n  "exposure"');
  });

  it("queues the same conversation, runs others concurrently, and snapshots teaching mode", async () => {
    vi.useFakeTimers();
    const sender = createMockReplySender();
    const first: MockReplyUpdate[] = [];
    const second: MockReplyUpdate[] = [];
    const other: MockReplyUpdate[] = [];
    const input = { conversationId: "one", teachingMode: true };
    const deliveries = [
      sender.send({ conversationId: "one", teachingMode: false }, (value) => first.push(value)),
      sender.send(input, (value) => second.push(value)),
      sender.send({ conversationId: "two", teachingMode: false }, (value) => other.push(value)),
    ];
    input.teachingMode = false;
    await vi.advanceTimersByTimeAsync(64);
    expect(first.length).toBeGreaterThan(1);
    expect(other.length).toBeGreaterThan(1);
    expect(second).toHaveLength(0);
    await vi.runAllTimersAsync();
    await Promise.all(deliveries);
    expect(first[first.length - 1]?.text).not.toContain("为什么这样调整");
    expect(second[second.length - 1]?.text).toContain("为什么这样调整");
  });

  it("cancels active and queued streams without publishing more chunks", async () => {
    vi.useFakeTimers();
    const sender = createMockReplySender();
    const onUpdate = vi.fn();
    const deliveries = Promise.allSettled([
      sender.send({ conversationId: "one", teachingMode: false }, onUpdate),
      sender.send({ conversationId: "one", teachingMode: false }, onUpdate),
    ]);
    await vi.advanceTimersByTimeAsync(64);
    const count = onUpdate.mock.calls.length;
    sender.cancelAll();
    await vi.runAllTimersAsync();
    expect((await deliveries).map((result) => result.status)).toEqual(["rejected", "rejected"]);
    expect(onUpdate).toHaveBeenCalledTimes(count);
    expect(vi.getTimerCount()).toBe(0);
  });
});
