import { type Agent, type Runner } from "@openai/agents";

export function createChat(agent: Agent, runner: Runner) {
  return async function chat(message: string): Promise<string> {
    if (!message.trim()) {
      throw new Error("消息不能为空");
    }

    const result = await runner.run(agent, message);

    if (!result.finalOutput?.trim()) {
      throw new Error("Agent 没有返回文本");
    }

    return result.finalOutput;
  };
}
