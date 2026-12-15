import {
  isAgentPreviewChanges,
  MAX_AGENT_PREVIEW_ROUNDS,
  type AgentConnection,
  type AgentGenerateRequest,
  type AgentParameterChanges,
  type AgentReply,
  type AgentPhotoSnapshot,
  type AgentPreviewChanges,
} from "@rawer/shared";
import { updateRawer } from "../agents/rawer.ts";
import { getConversation } from "./conversations.ts";
import { modelInput, photoInput, trimPhotoHistory } from "./input.ts";
import { createModelRunner } from "./modelRunner.ts";
import {
  collectParameterChanges,
  createToolContext,
  setPhotoPreview,
  toReplyChanges,
} from "./parameters.ts";
import { consumeTextStream } from "./textStream.ts";

function withoutFraming(parameters: AgentParameterChanges): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(parameters).filter(([key]) => key !== "crop" && key !== "geometry"),
  );
}

/** 在已有会话历史上执行本轮请求，转发文本流，并在执行完成后返回文本和参数变更。 */
export async function streamReply(
  request: AgentGenerateRequest["request"],
  connection: AgentConnection,
  onChunk: (text: string) => void,
  preview?: (changes: AgentPreviewChanges) => Promise<AgentPhotoSnapshot>,
): Promise<AgentReply> {
  const conversation = getConversation(request);
  const { agent, session } = conversation;
  updateRawer(agent, request);
  const context = createToolContext(request.photo);
  const runner = createModelRunner(connection, request.model.modelId);
  const settings = { ...agent.modelSettings };
  const signal = AbortSignal.timeout(180_000);
  let input = modelInput(request);
  let rendered = "{}";
  try {
    for (let round = 0; round <= MAX_AGENT_PREVIEW_ROUNDS; round++) {
      if (request.photo) await trimPhotoHistory(session);
      agent.modelSettings = {
        ...settings,
        toolChoice: round === MAX_AGENT_PREVIEW_ROUNDS ? "none" : "auto",
      };
      const beforeRound = structuredClone(context.parameters);
      const result = await runner.run(agent, input, {
        context,
        session,
        stream: true,
        signal,
        maxTurns: 12,
      });
      await consumeTextStream(
        result.toTextStream({ compatibleWithNodeStreams: true }),
        result.completed,
        onChunk,
      );
      let deferred = false;
      if (
        context.framingCommands?.length &&
        round < MAX_AGENT_PREVIEW_ROUNDS - 1 &&
        JSON.stringify(withoutFraming(beforeRound)) !==
          JSON.stringify(withoutFraming(context.parameters))
      ) {
        const crop = context.parameters.crop;
        const geometry = context.parameters.geometry;
        context.parameters = structuredClone(beforeRound);
        if (crop) context.parameters.crop = crop;
        if (geometry) context.parameters.geometry = geometry;
        deferred = true;
      }
      const changes = collectParameterChanges(context.parameters);
      const key = JSON.stringify(changes);
      if (!request.photo || (!context.resolveUpright && key === rendered)) {
        const text = result.finalOutput?.trim();
        if (!text) throw new Error("Model returned no text");
        return {
          type: "completed",
          requestId: request.requestId,
          conversationId: request.conversationId,
          messageCount: ++conversation.messageCount,
          text,
          model: request.model,
          ...toReplyChanges(changes),
        };
      }
      const edit = context.resolveUpright ? { ...changes, resolveUpright: true as const } : changes;
      if (!preview || !isAgentPreviewChanges(edit)) throw new Error("Preview unavailable");
      if (round === MAX_AGENT_PREVIEW_ROUNDS) throw new Error("Preview limit exceeded");
      const snapshot = await preview(edit);
      if (context.resolveUpright) {
        if (!snapshot.geometry) throw new Error("Preview unavailable");
        context.parameters.geometry = snapshot.geometry;
        delete context.resolveUpright;
      }
      setPhotoPreview(context, snapshot);
      rendered = JSON.stringify(collectParameterChanges(context.parameters));
      const review =
        round + 1 === MAX_AGENT_PREVIEW_ROUNDS
          ? "已达到调整上限，请直接给出最终结论，不再修改。"
          : deferred
            ? "同一轮的非构图调整已延后。请基于新构图继续完成最初需求，不要提前结束。"
            : "若无需再调整，直接给出最终结论；如需微调，只修改必要的目标值。";
      input = photoInput(
        snapshot,
        `这是第 ${round + 1} 次本地编辑的真实预览。请检查画面、当前参数和编辑结果是否符合最初需求。${review}`,
      );
      onChunk("\n\n");
    }
    throw new Error("Preview limit exceeded");
  } finally {
    agent.modelSettings = settings;
  }
}
