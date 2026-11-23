import process from "node:process";
import { serveStdio } from "./stdio.ts";

async function main() {
  // Native supplies credentials per Send; they never enter the WebView or session history.
  await serveStdio(process.stdin, (response) => {
    process.stdout.write(`${JSON.stringify(response)}\n`);
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Agent 运行失败");

  process.exitCode = 1;
});
