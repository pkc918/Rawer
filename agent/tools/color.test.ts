import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { createRawer } from "../agents/rawer.ts";
import { colorTool, type ToolContext } from "./index.ts";

it("registers set_color and preserves unrelated values across partial calls", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    color: { saturation: 20 },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test-model" },
      teachingMode: false,
    }).tools,
  ).toContain(colorTool);
  await expect(
    colorTool.invoke(
      context,
      JSON.stringify({
        temperature: null,
        temperatureKelvin: 5300,
        tint: null,
        tintAbsolute: -10,
        vibrance: 0,
        saturation: null,
        resetWhiteBalance: null,
      }),
    ),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    color: { temperatureKelvin: 5300, tintAbsolute: -10, vibrance: 0, saturation: 20 },
  });
  await expect(colorTool.invoke(context, '{"resetWhiteBalance":true}')).resolves.toBe(true);
  await expect(colorTool.invoke(context, '{"temperatureKelvin":6000}')).resolves.toBe(true);
  expect(parameters.color).toEqual({
    resetWhiteBalance: true,
    temperatureKelvin: 6000,
    vibrance: 0,
    saturation: 20,
  });
});

it.each([
  {},
  { saturation: null },
  { saturation: 101 },
  { vibrance: -101 },
  { temperature: 101 },
  { temperatureKelvin: 1999 },
  { temperatureKelvin: 50001 },
  { tintAbsolute: -101 },
  { saturation: "20" },
  { exposure: 1 },
  { resetWhiteBalance: false },
  { temperature: 20, tintAbsolute: 5 },
  { temperatureKelvin: 5000, tint: 5 },
])("rejects invalid or mixed-unit edits without changing context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = { light: {}, color: { saturation: 20 } };
  await expect(
    colorTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid color parameters or tool execution failed");
  expect(parameters).toEqual({ light: {}, color: { saturation: 20 } });
});

it("returns failure when no tool context is available", async () => {
  await expect(colorTool.invoke(new RunContext<ToolContext>(), '{"saturation":20}')).resolves.toBe(
    false,
  );
});
