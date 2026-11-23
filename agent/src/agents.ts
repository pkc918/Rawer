import { Agent } from "@openai/agents";
import type { AgentSendRequest } from "../../shared/agent-protocol.ts";

type TextAgentOptions = Pick<AgentSendRequest, "model" | "teachingMode">;

function textAgentConfig(request: TextAgentOptions) {
  return {
    model: request.model?.modelId ?? Agent.DEFAULT_MODEL_PLACEHOLDER,
    instructions: [
      "你是 Rawer 的摄影与修图助手。",
      "使用中文，简洁清楚地解释修图知识。",
      "你可以阅读本轮实际提供的文本和图片附件；仅有照片标识时，不能推断已看到当前照片。",
      "当前尚未接入照片编辑工具，不要声称已经修改了照片。",
      request.teachingMode
        ? "教学模式已开启。解释每个调整的原因、参数如何影响画面，并给出可操作的步骤。"
        : "教学模式已关闭。优先简洁回答和直接建议，按需补充解释。",
    ].join("\n"),
  };
}

export function createTextAgent(request: TextAgentOptions) {
  return new Agent({
    name: "Rawer Assistant",
    ...textAgentConfig(request),
    modelSettings: {
      maxTokens: 2048,
    },
  });
}

/** Apply the next Send's controls to the existing conversation Agent. */
export function updateTextAgent(agent: Agent, request: TextAgentOptions): void {
  const config = textAgentConfig(request);
  agent.model = config.model;
  agent.instructions = config.instructions;
}
