import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { createRawer } from "../agents/rawer.ts";
import { gradingTool, type ToolContext } from "./index.ts";
it("registers set_grading and merges only specified parameters", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    grading: { enabled: true, shadows: { hue: 210, saturation: 30 }, highlights: { hue: 40 } },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test" },
      teachingMode: false,
    }).tools,
  ).toContain(gradingTool);
  await expect(
    gradingTool.invoke(
      context,
      JSON.stringify({ enabled: false, shadows: { saturation: 0 }, balance: -20 }),
    ),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    grading: {
      enabled: false,
      shadows: { hue: 210, saturation: 0 },
      highlights: { hue: 40 },
      balance: -20,
    },
  });
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    gradingTool.invoke(
      new RunContext({ parameters: other }),
      JSON.stringify({ enabled: false, shadows: { saturation: 0 }, balance: -20 }),
    ),
  ).resolves.toBe(true);
  expect(parameters.light).toEqual({ exposure: 0.3 });
});
it.each([
  {},
  { enabled: null },
  { enabled: 1 },
  { shadows: {} },
  { shadows: { hue: 360 } },
  { shadows: { saturation: -1 } },
  { global: { luminance: 101 } },
  { amount: 101 },
  { blending: -1 },
  { balance: -101 },
  { exposure: 1 },
  { midtones: { extra: 1 } },
])("rejects invalid parameters without changing context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    grading: { enabled: true, shadows: { hue: 210, saturation: 30 }, highlights: { hue: 40 } },
  };
  await expect(
    gradingTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid grading parameters or tool execution failed");
  expect(parameters).toEqual({
    light: {},
    grading: { enabled: true, shadows: { hue: 210, saturation: 30 }, highlights: { hue: 40 } },
  });
});
it("rejects missing context", async () => {
  await expect(
    gradingTool.invoke(
      new RunContext<ToolContext>(),
      JSON.stringify({ enabled: false, shadows: { saturation: 0 }, balance: -20 }),
    ),
  ).resolves.toBe(false);
});
