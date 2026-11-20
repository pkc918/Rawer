import process from "node:process";
import { OpenAIProvider, Runner } from "@openai/agents";
import { loadConfig } from "./config.ts";
import { createTextAgent } from "./agents.ts";
import { createChat } from "./chat.ts";

const config = loadConfig();

const provider = new OpenAIProvider({
  apiKey: config.apiKey,
  baseURL: config.baseURL,
  useResponses: false,
});

const runner = new Runner({
  modelProvider: provider,
  tracingDisabled: true,
});

async function main() {
  const config = loadConfig();
  const agent = createTextAgent(config.model);
  const chat = createChat(agent, runner);

  const message = process.argv.slice(2).join(" ").trim() || "请介绍一下曝光和亮度的区别。";

  const answer = await chat(message);

  console.log(answer);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Agent 运行失败");

  process.exitCode = 1;
});
