import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { mixerColorKeys, mixerAxes, resolveMixer } from "@rawer/shared";
import { createRawer } from "../agents/rawer.ts";
import { mixerTool, type ToolContext } from "./index.ts";

it("registers set_mixer and accumulates axes without enabling or losing other edits", async () => {
  const previous = { enabled: false, red: { hue: 12, saturation: 20 }, blue: { luminance: 15 } };
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    color: { saturation: -10 },
    effects: { grain: 20 },
    curves: { refineSaturation: 50 },
    mixer: previous,
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test-model" },
      teachingMode: false,
    }).tools,
  ).toContain(mixerTool);
  await expect(
    mixerTool.invoke(
      context,
      JSON.stringify({
        enabled: null,
        red: { hue: null, saturation: -30, luminance: null },
        orange: null,
        yellow: null,
        green: null,
        aqua: null,
        blue: null,
        purple: null,
        magenta: null,
      }),
    ),
  ).resolves.toBe(true);
  await expect(
    mixerTool.invoke(context, '{"red":{"luminance":0},"orange":{"hue":10}}'),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    color: { saturation: -10 },
    effects: { grain: 20 },
    curves: { refineSaturation: 50 },
    mixer: {
      enabled: false,
      red: { hue: 12, saturation: -30, luminance: 0 },
      orange: { hue: 10 },
      blue: { luminance: 15 },
    },
  });
  expect(previous).toEqual({
    enabled: false,
    red: { hue: 12, saturation: 20 },
    blue: { luminance: 15 },
  });
  await expect(
    mixerTool.invoke(
      context,
      '{"enabled":true,"red":{"hue":null,"saturation":null,"luminance":null}}',
    ),
  ).resolves.toBe(true);
  expect(parameters.mixer).toMatchObject({
    enabled: true,
    red: { hue: 12, saturation: -30, luminance: 0 },
  });
  await expect(mixerTool.invoke(context, '{"enabled":false}')).resolves.toBe(true);
  expect(parameters.mixer?.enabled).toBe(false);
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    mixerTool.invoke(new RunContext({ parameters: other }), '{"green":{"hue":0}}'),
  ).resolves.toBe(true);
  expect(other).toEqual({ light: {}, mixer: { green: { hue: 0 } } });
});

it.each(mixerAxes)("validates both limits of %s for every color band", async (axis) => {
  const parameters: ToolContext["parameters"] = { light: {} };
  const context = new RunContext({ parameters });
  for (const value of [-100, 100]) {
    const changes = Object.fromEntries(mixerColorKeys.map((key) => [key, { [axis]: value }]));
    await expect(mixerTool.invoke(context, JSON.stringify(changes))).resolves.toBe(true);
    expect(parameters.mixer).toEqual(changes);
  }
  for (const key of mixerColorKeys) {
    for (const value of [-101, 101]) {
      await expect(
        mixerTool.invoke(context, JSON.stringify({ [key]: { [axis]: value } })),
      ).resolves.toBe("Invalid mixer parameters or tool execution failed");
      expect(parameters.mixer?.[key]?.[axis]).toBe(100);
    }
  }
});

it("accepts all neutral settings to reset the mixer", async () => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    mixer: { enabled: false, red: { hue: 20 } },
  };
  await expect(
    mixerTool.invoke(new RunContext({ parameters }), JSON.stringify(resolveMixer())),
  ).resolves.toBe(true);
  expect(parameters.mixer).toEqual(resolveMixer());
});

it.each([
  {},
  { enabled: null },
  { red: {} },
  { red: { hue: null } },
  { enabled: 1 },
  { enabled: "false" },
  { cyan: { hue: 10 } },
  { exposure: 1 },
  { red: [] },
  { red: 20 },
  { red: { range: 10 } },
  { blue: { hue: "20" } },
  { green: { saturation: true } },
  { magenta: { luminance: -101 } },
])("rejects invalid mixer changes without modifying context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    mixer: { enabled: false, red: { hue: 20 } },
  };
  await expect(
    mixerTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid mixer parameters or tool execution failed");
  expect(parameters).toEqual({ light: {}, mixer: { enabled: false, red: { hue: 20 } } });
});

it("returns failure without a tool context", async () => {
  await expect(mixerTool.invoke(new RunContext<ToolContext>(), '{"enabled":false}')).resolves.toBe(
    false,
  );
});
