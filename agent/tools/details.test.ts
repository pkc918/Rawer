import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { createRawer } from "../agents/rawer.ts";
import { detailsTool, type ToolContext } from "./index.ts";
import { detailLimits } from "@rawer/shared";
it.each(Object.entries(detailLimits))("validates both limits for %s", async (key, [min, max]) => {
  const parameters: ToolContext["parameters"] = { light: {} };
  const context = new RunContext({ parameters });
  for (const value of [min, max])
    await expect(detailsTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(true);
  for (const value of [min - 0.01, max + 0.01])
    await expect(detailsTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(
      "Invalid details parameters or tool execution failed",
    );
  expect(parameters.details).toEqual({ [key]: max });
});
it("registers set_details and merges only specified parameters", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    details: { enabled: false, sharpening: 10, noiseEnabled: true, luminanceNoise: 20 },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test" },
      teachingMode: false,
    }).tools,
  ).toContain(detailsTool);
  await expect(
    detailsTool.invoke(
      context,
      JSON.stringify({ sharpening: 35, radius: 1.5, noiseEnabled: false, masking: 0 }),
    ),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    details: {
      enabled: false,
      sharpening: 35,
      noiseEnabled: false,
      luminanceNoise: 20,
      radius: 1.5,
      masking: 0,
    },
  });
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    detailsTool.invoke(
      new RunContext({ parameters: other }),
      JSON.stringify({ sharpening: 35, radius: 1.5, noiseEnabled: false, masking: 0 }),
    ),
  ).resolves.toBe(true);
  expect(parameters.light).toEqual({ exposure: 0.3 });
});
it.each([
  {},
  { enabled: null },
  { noiseEnabled: 1 },
  { sharpening: 151 },
  { radius: 0.49 },
  { radius: 3.01 },
  { detail: 101 },
  { luminanceNoise: -1 },
  { colorNoise: "20" },
  { exposure: 1 },
])("rejects invalid parameters without changing context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    details: { enabled: false, sharpening: 10, noiseEnabled: true, luminanceNoise: 20 },
  };
  await expect(
    detailsTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid details parameters or tool execution failed");
  expect(parameters).toEqual({
    light: {},
    details: { enabled: false, sharpening: 10, noiseEnabled: true, luminanceNoise: 20 },
  });
});
it("rejects missing context", async () => {
  await expect(
    detailsTool.invoke(
      new RunContext<ToolContext>(),
      JSON.stringify({ sharpening: 35, radius: 1.5, noiseEnabled: false, masking: 0 }),
    ),
  ).resolves.toBe(false);
});
