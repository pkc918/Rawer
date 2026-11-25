import type { Readable } from "node:stream";
import { finished } from "node:stream/promises";

export async function consumeTextStream(
  stream: Readable,
  completed: Promise<void>,
  onChunk: (text: string) => void,
): Promise<void> {
  stream.on("data", (chunk: string | Buffer) => {
    try {
      onChunk(String(chunk));
    } catch (error) {
      stream.destroy(error instanceof Error ? error : new Error("无法传递流式响应"));
    }
  });
  await Promise.all([finished(stream), completed]);
}
