import type { Readable } from "node:stream";
import { finished } from "node:stream/promises";

/** 按顺序转发文本片段，等待流和模型执行均完成，并传播读取、执行或交付错误。 */
export async function consumeTextStream(
  stream: Readable,
  completed: Promise<void>,
  onChunk: (text: string) => void,
): Promise<void> {
  // 将片段转为字符串交给调用方；交付异常时销毁流，使消费过程失败。
  stream.on("data", (chunk: string | Buffer) => {
    try {
      onChunk(String(chunk));
    } catch (error) {
      stream.destroy(error instanceof Error ? error : new Error("Stream delivery failed"));
    }
  });
  await Promise.all([finished(stream), completed]);
}
