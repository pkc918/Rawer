import process from "node:process";

function main(args: string[]): void {
  if (args.includes("--help") || args.includes("-h")) {
    console.log("Usage: vp run agent [message]");
    console.log("Example: vp run agent Hello Rawer");
    return;
  }

  const message = args.join(" ").trim() || "Hello, Rawer!";
  console.log("Rawer agent CLI demo");
  console.log(`Input: ${message}`);
}

main(process.argv.slice(2));
