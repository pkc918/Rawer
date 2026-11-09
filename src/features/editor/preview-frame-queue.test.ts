import { describe, expect, it } from "vite-plus/test";
import { PreviewFrameQueue } from "./preview-frame-queue";
function scheduler() {
  let next = 0;
  const frames = new Map<number, FrameRequestCallback>();
  return {
    frames,
    request: (callback: FrameRequestCallback) => {
      frames.set(++next, callback);
      return next;
    },
    cancel: (id: number) => {
      frames.delete(id);
    },
    run: () => {
      const entries = [...frames];
      frames.clear();
      for (const [, callback] of entries) callback(0);
    },
  };
}
describe("brush preview scheduling", () => {
  it("coalesces a burst into one preview while retaining all recorded path points", () => {
    const clock = scheduler(),
      queue = new PreviewFrameQueue(clock.request, clock.cancel);
    const points: number[] = [],
      previews: number[][] = [];
    for (let i = 0; i < 100; i++) {
      points.push(i);
      queue.schedule(() => previews.push(points.slice()));
    }
    expect(clock.frames.size).toBe(1);
    expect(previews).toHaveLength(0);
    clock.run();
    expect(previews).toEqual([points]);
  });
  it("cancels pending work on release, escape, photo changes and unmount", () => {
    const clock = scheduler(),
      queue = new PreviewFrameQueue(clock.request, clock.cancel);
    let calls = 0;
    queue.schedule(() => calls++);
    queue.cancel();
    clock.run();
    expect(calls).toBe(0);
    expect(clock.frames.size).toBe(0);
    queue.schedule(() => calls++);
    clock.run();
    expect(calls).toBe(1);
  });
  it("accepts another frame after delivering the previous one", () => {
    const clock = scheduler(),
      queue = new PreviewFrameQueue(clock.request, clock.cancel);
    let calls = 0;
    queue.schedule(() => {
      calls++;
      queue.schedule(() => calls++);
    });
    clock.run();
    expect(calls).toBe(1);
    expect(clock.frames.size).toBe(1);
    clock.run();
    expect(calls).toBe(2);
  });
});
