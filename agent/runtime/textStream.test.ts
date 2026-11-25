import { Readable } from "node:stream";
import { expect, it, vi } from "vite-plus/test";
import { consumeTextStream } from "./textStream.ts";

it("forwards chunks in order and waits for completion", async () => {
  let finish!: () => void;
  const completed = new Promise<void>((resolve) => (finish = resolve));
  const onChunk = vi.fn();
  let settled = false;
  const pending = consumeTextStream(Readable.from(["一", "二"]), completed, onChunk).then(() => {
    settled = true;
  });
  await vi.waitFor(() => expect(onChunk).toHaveBeenCalledTimes(2));
  expect(onChunk.mock.calls).toEqual([["一"], ["二"]]);
  expect(settled).toBe(false);
  finish();
  await pending;
});

it("propagates stream, completion, and delivery failures", async () => {
  const streamError = new Error("stream failed");
  const stream = new Readable({
    read() {
      this.destroy(streamError);
    },
  });
  await expect(consumeTextStream(stream, Promise.resolve(), () => {})).rejects.toBe(streamError);

  const completionError = new Error("completion failed");
  await expect(
    consumeTextStream(Readable.from([]), Promise.reject(completionError), () => {}),
  ).rejects.toBe(completionError);

  const deliveryError = new Error("delivery failed");
  await expect(
    consumeTextStream(Readable.from(["text"]), Promise.resolve(), () => {
      throw deliveryError;
    }),
  ).rejects.toBe(deliveryError);
});
