import { describe, expect, it, vi } from "vite-plus/test";
import { LatestSaveQueue } from "./latest-save-queue";
describe("latest project saves", () => {
  it("saves only the final snapshot in a burst and flushes on exit", async () => {
    vi.useFakeTimers();
    try {
      const write = vi.fn(async (_value: number) => {});
      const queue = new LatestSaveQueue(write);
      for (let i = 0; i < 100; i++) queue.schedule(i);
      expect(write).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(250);
      expect(write.mock.calls).toEqual([[99]]);
      queue.schedule(100);
      await queue.flush();
      expect(write.mock.calls).toEqual([[99], [100]]);
      await vi.runAllTimersAsync();
      expect(write).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it("serializes writes without retaining obsolete queued snapshots", async () => {
    let release!: () => void;
    const write = vi.fn((n: number) =>
      n === 1
        ? new Promise<void>((resolve) => {
            release = resolve;
          })
        : Promise.resolve(),
    );
    const queue = new LatestSaveQueue(write);
    queue.schedule(1);
    const flushing = queue.flush();
    queue.schedule(2);
    queue.schedule(3);
    expect(write.mock.calls).toEqual([[1]]);
    release();
    await flushing;
    expect(write.mock.calls).toEqual([[1], [3]]);
    await queue.flush();
    expect(write).toHaveBeenCalledTimes(2);
  });
});
