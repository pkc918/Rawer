import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { effectsParameterRanges } from "@rawer/shared";
import { createRawer } from "../agents/rawer.ts";
import { effectsTool, type ToolContext } from "./index.ts";

it("registers set_effects and accumulates only specified effects in this request", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    color: { saturation: 20 },
    effects: { grain: 30, grainSize: 40, grainRoughness: 60 },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test-model" },
      teachingMode: false,
    }).tools,
  ).toContain(effectsTool);
  await expect(
    effectsTool.invoke(
      context,
      JSON.stringify({
        texture: 10,
        clarity: null,
        dehaze: 15,
        vignette: -20,
        grain: 0,
        grainSize: null,
        grainRoughness: null,
      }),
    ),
  ).resolves.toBe(true);
  await expect(effectsTool.invoke(context, '{"texture":0,"clarity":20}')).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    color: { saturation: 20 },
    effects: {
      texture: 0,
      clarity: 20,
      dehaze: 15,
      vignette: -20,
      grain: 0,
      grainSize: 40,
      grainRoughness: 60,
    },
  });
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    effectsTool.invoke(new RunContext({ parameters: other }), '{"grainSize":25}'),
  ).resolves.toBe(true);
  expect(other).toEqual({ light: {}, effects: { grainSize: 25 } });
});

it.each(Object.entries(effectsParameterRanges))(
  "validates both limits for %s",
  async (key, [min, max]) => {
    const parameters: ToolContext["parameters"] = { light: {} };
    const context = new RunContext({ parameters });
    for (const value of [min, max]) {
      await expect(effectsTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(
        true,
      );
      expect(parameters.effects).toEqual({ [key]: value });
    }
    for (const value of [min - 1, max + 1]) {
      await expect(effectsTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(
        "Invalid effects parameters or tool execution failed",
      );
      expect(parameters.effects).toEqual({ [key]: max });
    }
  },
);

it.each([
  {},
  { grain: null },
  { texture: "20" },
  { grain: false },
  { exposure: 1 },
  { saturation: 20 },
])("rejects malformed effects without modifying context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = { light: {}, effects: { grain: 25 } };
  await expect(
    effectsTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid effects parameters or tool execution failed");
  expect(parameters).toEqual({ light: {}, effects: { grain: 25 } });
});

it("returns failure without a tool context", async () => {
  await expect(effectsTool.invoke(new RunContext<ToolContext>(), '{"texture":20}')).resolves.toBe(
    false,
  );
});
