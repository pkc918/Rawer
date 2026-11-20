import { Agent } from "@openai/agents";

export function createTextAgent(model?: string) {
  return new Agent({
    name: "Rawer Assistant",
    model,
    instructions: [
      "你是 Rawer 的摄影与修图助手。",
      "使用中文，简洁清楚地解释修图知识。",
      "当前尚未接入照片和编辑工具。",
      "不要声称已经查看或修改了照片。",
    ].join("\n"),
    modelSettings: {
      maxTokens: 512,
    },
  });
}
