import process from "node:process";
import { createInterface } from "node:readline";

async function main(args: string[]): Promise<void> {
  if (args.includes("--help") || args.includes("-h")) {
    console.log("Usage: vp run agent [message] | --stdio");
    console.log("Example: vp run agent Hello Rawer");
    return;
  }

  if (args.includes("--stdio")) {
    const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
    console.log("[agent] Ready to receive messages");

    // Each input line is a JSON string, so messages can contain newlines.
    for await (const line of input) {
      try {
        const message: unknown = JSON.parse(line);
        if (typeof message !== "string") {
          throw new Error("Expected a JSON string");
        }
        console.log(`[agent] Received: ${message}`);
      } catch (error) {
        console.error("[agent] Invalid message:", error instanceof Error ? error.message : error);
      }
    }
    return;
  }

  const message = args.join(" ").trim() || "Hello, Rawer!";
  console.log("Rawer agent CLI demo");
  console.log(`Input: ${message}`);
}

await main(process.argv.slice(2));
