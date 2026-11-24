type MockReplyInput = {
  conversationId: string;
  teachingMode: boolean;
};

export type MockReplyUpdate = { text: string; final: boolean };

function createMockAnswer(input: MockReplyInput) {
  return [
    "以下是 **Mock 流式回答**，用于预览排版；尚未分析照片，也不会修改调色参数。",
    "### 调色思路\n\n先从光线入手，再微调色彩，保留画面自然的层次。",
    "1. **整理明暗**：轻抬曝光，压低高光，保留亮部细节。\n2. **调整色彩**：让白平衡略微偏暖，适当降低饱和度。\n3. **增加质感**：轻抬黑位，让暗部过渡更柔和。",
    "### 示例参数\n\n| 参数 | 建议值 |\n| --- | --- |\n| 曝光 | +0.25 EV |\n| 高光 | −20 |\n| 阴影 | +15 |\n| 饱和度 | −5 |",
    "> 这些数值仅用于展示表格效果，实际调色仍需结合照片判断。",
    '### 参数片段\n\n```json\n{\n  "exposure": 0.25,\n  "highlights": -20,\n  "shadows": 15,\n  "saturation": -5\n}\n```',
    ...(input.teachingMode
      ? [
          "### 为什么这样调整？\n\n降低高光可以保留亮部层次；提亮阴影能让暗处细节更清楚。建议每次只调整一个维度，再对比前后效果。",
        ]
      : []),
    "你可以继续发送消息，查看多轮流式输出的效果。",
  ].join("\n\n");
}

function pause(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, 32);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function createMockReplySender() {
  const pending = new Map<string, Promise<void>>();
  const controllers = new Set<AbortController>();

  return {
    send(input: MockReplyInput, onUpdate: (update: MockReplyUpdate) => void): Promise<void> {
      // Snapshot before queueing, so later edits never change a pending response.
      const characters = Array.from(createMockAnswer(input));
      const controller = new AbortController();
      controllers.add(controller);
      const { signal } = controller;
      const { conversationId } = input;
      const result = (pending.get(conversationId) ?? Promise.resolve()).then(async () => {
        signal.throwIfAborted();
        let text = "";
        onUpdate({ text, final: false });
        for (let index = 0; index < characters.length; index += 4) {
          await pause(signal);
          text += characters.slice(index, index + 4).join("");
          onUpdate({ text, final: index + 4 >= characters.length });
        }
      });
      const tail = result.then(
        () => {},
        () => {},
      );
      pending.set(conversationId, tail);
      void tail.then(() => {
        controllers.delete(controller);
        if (pending.get(conversationId) === tail) pending.delete(conversationId);
      });
      return result;
    },
    cancelAll() {
      for (const controller of controllers) controller.abort();
    },
  };
}
