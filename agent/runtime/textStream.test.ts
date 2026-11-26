import { Readable } from "node:stream";
import { expect, it, vi } from "vite-plus/test";
import { consumeTextStream } from "./textStream.ts";

// 验证文本按顺序交付，且消费过程会继续等待模型执行完成。
it("forwards chunks in order and waits for completion", async () => {
  let finish!: () => void;
  // 保存完成回调，使测试可以独立控制模型执行的结束时机。
  const completed = new Promise<void>((resolve) => (finish = resolve));
  const onChunk = vi.fn();
  let settled = false;
  // 仅在文本流和模型执行均完成后标记消费过程已结束。
  const pending = consumeTextStream(Readable.from(["一", "二"]), completed, onChunk).then(() => {
    settled = true;
  });
  // 等待两个文本片段均已交付，再检查消费过程仍未结束。
  await vi.waitFor(() => expect(onChunk).toHaveBeenCalledTimes(2));
  expect(onChunk.mock.calls).toEqual([["一"], ["二"]]);
  expect(settled).toBe(false);
  finish();
  await pending;
});

// 验证流读取失败、模型执行失败和片段交付失败都会使消费过程拒绝。
it("propagates stream, completion, and delivery failures", async () => {
  const streamError = new Error("stream failed");
  const stream = new Readable({
    /** 在首次读取时销毁流，用于模拟底层读取错误。 */
    read() {
      this.destroy(streamError);
    },
  });
  // 忽略文本片段，让断言仅检查读取错误的传播。
  await expect(consumeTextStream(stream, Promise.resolve(), () => {})).rejects.toBe(streamError);

  const completionError = new Error("completion failed");
  await expect(
    // 忽略文本片段，让断言仅检查模型执行错误的传播。
    consumeTextStream(Readable.from([]), Promise.reject(completionError), () => {}),
  ).rejects.toBe(completionError);

  const deliveryError = new Error("delivery failed");
  await expect(
    // 在交付片段时主动抛错，用于模拟调用方处理失败。
    consumeTextStream(Readable.from(["text"]), Promise.resolve(), () => {
      throw deliveryError;
    }),
  ).rejects.toBe(deliveryError);
});
