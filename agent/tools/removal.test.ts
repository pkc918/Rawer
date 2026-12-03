import { RunContext } from "@openai/agents";
import { expect, it } from "vite-plus/test";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";
import type { ToolContext } from "./context.ts";
import { removalTool } from "./removal.ts";

it.each([
  ["dust", "marked"],
  ["marked", "dust"],
] as const)(
  "merges %s then %s without changing prior snapshots or other edits",
  async (first, second) => {
    const photo = agentPhoto();
    photo.removal = { markedCount: 2 };
    const parameters: ToolContext["parameters"] = { light: { exposure: 0.5 } };
    const context = new RunContext({ photo, parameters });
    const invoke = (operation: "dust" | "marked") =>
      removalTool.invoke(
        context,
        JSON.stringify({ dust: operation === "dust", marked: operation === "marked" }),
      );

    await expect(invoke(first)).resolves.toContain("等待真实预览");
    const firstPatch = parameters.removal;
    expect(firstPatch).toEqual({ [first]: true });
    await expect(invoke(second)).resolves.toContain("等待真实预览");
    expect(firstPatch).toEqual({ [first]: true });
    expect(parameters).toEqual({ light: { exposure: 0.5 }, removal: { dust: true, marked: true } });

    photo.removal = { markedCount: 0, removedMarks: 2, removedDust: 0 };
    const merged = parameters.removal;
    await expect(invoke("marked")).resolves.toBe("本轮已请求这些操作。");
    await expect(invoke("dust")).resolves.toBe("本轮已请求这些操作。");
    expect(parameters.removal).toBe(merged);
  },
);

it.each([undefined, { markedCount: 0 }])(
  "still requests dust detection without pending marks: %j",
  async (status) => {
    const photo = { ...agentPhoto(), removal: status };
    const parameters: ToolContext["parameters"] = { light: {} };
    const context = new RunContext({ photo, parameters });
    await expect(removalTool.invoke(context, '{"dust":true,"marked":true}')).resolves.toBe(
      "已请求检测污点。当前没有圈选区域。",
    );
    expect(parameters.removal).toEqual({ dust: true });
  },
);

it("leaves the request untouched when there is no photo", async () => {
  const parameters: ToolContext["parameters"] = { light: {} };
  await expect(
    removalTool.invoke(new RunContext({ parameters }), '{"dust":true,"marked":false}'),
  ).resolves.toBe("当前没有可用的照片。");
  expect(parameters).toEqual({ light: {} });
});

it.each([
  "{",
  '{"marked":true}',
  '{"dust":false,"marked":"true"}',
  '{"dust":false,"marked":false}',
  '{"dust":false,"marked":true,"points":[{"x":0.5,"y":0.5}]}',
])("rejects invalid tool arguments without modifying valid queued work: %s", async (args) => {
  const photo = { ...agentPhoto(), removal: { markedCount: 1 } };
  const queued = { dust: true } as const;
  const parameters: ToolContext["parameters"] = { light: {}, removal: queued };
  const context = new RunContext({ photo, parameters });
  await expect(removalTool.invoke(context, args)).resolves.toBe(
    "Invalid removal parameters or tool execution failed",
  );
  expect(parameters.removal).toBe(queued);
  expect(queued).toEqual({ dust: true });
});
