import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { dispatchLine } from "./dispatch.ts";

/** 按行接收输入流中的 IPC 请求，并将响应以逐行 JSON 写入标准输出。 */
export function serveStdio(input: Readable): void {
  const lines = createInterface({ input });
  // 独立分发每一行请求，不在读取循环中等待模型执行完成。
  lines.on("line", (line) => {
    // 将单条响应序列化为一行 JSON，供原生通信层读取。
    void dispatchLine(line, (response) => {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    });
  });
}
