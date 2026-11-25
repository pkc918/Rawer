import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { dispatchLine } from "./dispatch.ts";

export function serveStdio(input: Readable): void {
  const lines = createInterface({ input });
  lines.on("line", (line) => {
    void dispatchLine(line, (response) => {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    });
  });
}
