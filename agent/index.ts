import process from "node:process";
// import { serveStdio } from "./ipc/stdio.ts";

async function main() {
  //
  // // Receive-only: stdin carries requests, stdout carries receipts, and stderr carries logs.
  // await serveStdio(process.stdin, (response) => {
  //   process.stdout.write(`${JSON.stringify(response)}\n`);
  // });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Agent 运行失败");

  process.exitCode = 1;
});
