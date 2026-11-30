import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { createRawer } from "../agents/rawer.ts";
import { calibrationTool, type ToolContext } from "./index.ts";
import { calibrationKeys } from "@rawer/shared";
it.each(calibrationKeys)("validates both limits for %s", async (key) => {
  const parameters: ToolContext["parameters"] = { light: {} };
  const context = new RunContext({ parameters });
  for (const value of [-100, 100])
    await expect(calibrationTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(
      true,
    );
  for (const value of [-101, 101])
    await expect(calibrationTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(
      "Invalid calibration parameters or tool execution failed",
    );
  expect(parameters.calibration).toEqual({ [key]: 100 });
});
it("registers the manual adjustment and crop tools", () => {
  const agent = createRawer({
    model: { providerId: "test", accountId: "test", modelId: "test" },
    teachingMode: false,
  });
  expect(agent.tools.map((tool) => tool.name).sort()).toEqual(
    [
      "set_light",
      "set_color",
      "set_effects",
      "set_curves",
      "set_mixer",
      "set_grading",
      "set_details",
      "set_optics",
      "set_lens_blur",
      "set_calibration",
      "set_crop",
    ].sort(),
  );
});
it("registers set_calibration and merges only specified parameters", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    calibration: { enabled: false, redHue: 20, blueHue: 10, shadowTint: 8 },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test" },
      teachingMode: false,
    }).tools,
  ).toContain(calibrationTool);
  await expect(
    calibrationTool.invoke(
      context,
      JSON.stringify({ shadowTint: 0, redSaturation: -20, blueSaturation: 10 }),
    ),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    calibration: {
      enabled: false,
      redHue: 20,
      blueHue: 10,
      shadowTint: 0,
      redSaturation: -20,
      blueSaturation: 10,
    },
  });
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    calibrationTool.invoke(
      new RunContext({ parameters: other }),
      JSON.stringify({ shadowTint: 0, redSaturation: -20, blueSaturation: 10 }),
    ),
  ).resolves.toBe(true);
  expect(parameters.light).toEqual({ exposure: 0.3 });
});
it.each([
  {},
  { enabled: null },
  { enabled: 1 },
  { shadowTint: -101 },
  { redHue: 101 },
  { redSaturation: "20" },
  { greenHue: -101 },
  { greenSaturation: 101 },
  { blueHue: -101 },
  { blueSaturation: 101 },
  { exposure: 1 },
])("rejects invalid parameters without changing context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    calibration: { enabled: false, redHue: 20, blueHue: 10, shadowTint: 8 },
  };
  await expect(
    calibrationTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid calibration parameters or tool execution failed");
  expect(parameters).toEqual({
    light: {},
    calibration: { enabled: false, redHue: 20, blueHue: 10, shadowTint: 8 },
  });
});
it("rejects missing context", async () => {
  await expect(
    calibrationTool.invoke(
      new RunContext<ToolContext>(),
      JSON.stringify({ shadowTint: 0, redSaturation: -20, blueSaturation: 10 }),
    ),
  ).resolves.toBe(false);
});
