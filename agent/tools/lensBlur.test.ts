import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { createRawer } from "../agents/rawer.ts";
import { lensBlurTool, type ToolContext } from "./index.ts";
it("validates depth maps and strokes and preserves snapshots across calls", async () => {
  const parameters: ToolContext["parameters"] = { light: {} };
  const context = new RunContext({ parameters });
  const depthMap = { width: 2, height: 2, values: [0, 0.5, 0.5, 1] };
  const strokes = [{ mode: "focus", size: 12, feather: 70, points: [{ x: 0, y: 1 }] }];
  await expect(
    lensBlurTool.invoke(
      context,
      JSON.stringify({ source: "map", depthMap, strokes, enabled: true }),
    ),
  ).resolves.toBe(true);
  const previous = parameters.lensBlur;
  await expect(lensBlurTool.invoke(context, '{"strokes":[],"enabled":false}')).resolves.toBe(true);
  expect(previous).toEqual({ source: "map", depthMap, strokes, enabled: true });
  expect(parameters.lensBlur).toEqual({ source: "map", depthMap, strokes: [], enabled: false });
  for (const changes of [
    { depthMap: { ...depthMap, width: 257 } },
    { depthMap: { ...depthMap, values: [0, 0, 0, 2] } },
    { strokes: [{ ...strokes[0], points: [{ x: -1, y: 0 }] }] },
    { strokes: [{ ...strokes[0], extra: 1 }] },
    { strokes: [{ ...strokes[0], feather: 101 }] },
    { strokes: Array.from({ length: 65 }, () => strokes[0]) },
    { strokes: [{ ...strokes[0], points: Array.from({ length: 257 }, () => ({ x: 0, y: 0 })) }] },
  ])
    await expect(lensBlurTool.invoke(context, JSON.stringify(changes))).resolves.toBe(
      "Invalid lens blur parameters or tool execution failed",
    );
});
it("registers set_lens_blur and merges only specified parameters", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    lensBlur: { enabled: false, centerX: 70, strokes: [] },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test" },
      teachingMode: false,
    }).tools,
  ).toContain(lensBlurTool);
  await expect(
    lensBlurTool.invoke(
      context,
      JSON.stringify({ amount: 40, shape: "pentagon", focusNear: 10, focusFar: 60 }),
    ),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    lensBlur: {
      enabled: false,
      centerX: 70,
      strokes: [],
      amount: 40,
      shape: "pentagon",
      focusNear: 10,
      focusFar: 60,
    },
  });
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    lensBlurTool.invoke(
      new RunContext({ parameters: other }),
      JSON.stringify({ amount: 40, shape: "pentagon", focusNear: 10, focusFar: 60 }),
    ),
  ).resolves.toBe(true);
  expect(parameters.light).toEqual({ exposure: 0.3 });
});
it.each([
  {},
  { enabled: null },
  { amount: 101 },
  { angle: 181 },
  { shape: "square" },
  { source: "other" },
  { source: "map" },
  { focusNear: 10 },
  { focusFar: 60 },
  { focusNear: 60, focusFar: 10 },
  { depthMap: { width: 2, height: 2, values: [0] } },
  { strokes: [{ mode: "focus", size: 0, feather: 50, points: [{ x: 0, y: 0 }] }] },
  { exposure: 1 },
])("rejects invalid parameters without changing context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    lensBlur: { enabled: false, centerX: 70, strokes: [] },
  };
  await expect(
    lensBlurTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid lens blur parameters or tool execution failed");
  expect(parameters).toEqual({ light: {}, lensBlur: { enabled: false, centerX: 70, strokes: [] } });
});
it("rejects missing context", async () => {
  await expect(
    lensBlurTool.invoke(
      new RunContext<ToolContext>(),
      JSON.stringify({ amount: 40, shape: "pentagon", focusNear: 10, focusFar: 60 }),
    ),
  ).resolves.toBe(false);
});
