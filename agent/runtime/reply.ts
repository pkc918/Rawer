import { Agent, OpenAIProvider, Runner } from "@openai/agents";
import type { AgentConnection } from "@rawer/shared";

export async function streamReply(
    prompt: string,
    modelId: string,
    connection: AgentConnection,
): Promise<string> {
    return new Promise(() => {})
}