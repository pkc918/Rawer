import { RunContext } from "@openai/agents";
import { defaultCrop } from "@rawer/shared";
import { expect, it } from "vite-plus/test";
import { cropTool, type ToolContext } from "./index.ts";

it("sets a crop frame, applies an absolute rotation and resets only the crop", async () => {
  const context: ToolContext = {
    parameters: { light: { exposure: 1 } },
    crop: { base: { ...defaultCrop }, sourceAspect: 2 },
  };
  const run = new RunContext(context);
  const rect = { x: 0.25, y: 0.125, width: 0.5, height: 0.75 };
  await expect(cropTool.invoke(run, JSON.stringify({ rect }))).resolves.toBe(true);
  expect(context.parameters.crop).toEqual({ ...defaultCrop, ...rect });
  await expect(cropTool.invoke(run, '{"angle":15}')).resolves.toBe(true);
  expect(context.parameters.crop).toEqual({ ...defaultCrop, ...rect, angle: 15 });
  await expect(cropTool.invoke(run, '{"reset":true}')).resolves.toBe(true);
  expect(context.parameters).toEqual({ light: { exposure: 1 }, crop: defaultCrop });
});

it("rejects invalid or conflicting commands before changing the crop", async () => {
  const context: ToolContext = {
    parameters: { light: {} },
    crop: { base: { ...defaultCrop }, sourceAspect: 2 },
  };
  const run = new RunContext(context);
  for (const input of [
    "{}",
    '{"rect":{"x":0.75,"y":0,"width":0.5,"height":1}}',
    '{"rect":{"x":0,"y":0,"width":0.5}}',
    '{"angle":181}',
    '{"aspect":0}',
    '{"reset":true,"angle":0}',
  ])
    await expect(cropTool.invoke(run, input)).resolves.toBe(
      "Invalid crop parameters or tool execution failed",
    );
  expect(context.parameters.crop).toBeUndefined();
  await expect(
    cropTool.invoke(new RunContext<ToolContext>({ parameters: { light: {} } }), '{"aspect":1}'),
  ).resolves.toBe(false);
});
