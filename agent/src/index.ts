import process from "node:process";
import { fileURLToPath } from "node:url";
import { register } from "tsx/esm/api";

async function main() {
  // Resolve aliases from the agent configuration, regardless of the launch directory.
  register({ tsconfig: fileURLToPath(new URL("../tsconfig.json", import.meta.url)) });
  const { serveStdio } = await import("@agent/ipc/stdio.ts");

  // Receive-only: stdin carries requests, stdout carries receipts, and stderr carries logs.
  await serveStdio(process.stdin, (response) => {
    process.stdout.write(`${JSON.stringify(response)}\n`);
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Agent 运行失败");

  process.exitCode = 1;
});
