import { RunContext } from "@openai/agents";
import { defaultCrop } from "@rawer/shared";
import { expect, it } from "vite-plus/test";
import { cropTool } from "./index.ts";
import { createToolContext } from "../runtime/parameters.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";

it("computes crop settings without modifying the request draft", async () => {
  const photo = agentPhoto();
  photo.sourceAspect = 2;
  const context = createToolContext(photo);
  const run = new RunContext(context);
  const rect = { x: 0.25, y: 0.125, width: 0.5, height: 0.75 };
  await expect(cropTool.invoke(run, JSON.stringify({ rect, angle: 15 }))).resolves.toEqual({
    ...defaultCrop,
    ...rect,
    angle: 15,
  });
  await expect(cropTool.invoke(run, '{"reset":true}')).resolves.toEqual(defaultCrop);
  expect(context.parameters).toEqual({ light: {} });
  expect(photo.parameters.crop).toEqual(defaultCrop);
});

it("rejects invalid or conflicting commands before changing the crop", async () => {
  const context = createToolContext(agentPhoto());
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
  await expect(cropTool.invoke(new RunContext(createToolContext()), '{"aspect":1}')).resolves.toBe(
    "Invalid crop parameters or tool execution failed",
  );
});

it("supports the original ratio, swapping the ratio and unlocking the crop", async () => {
  const photo = agentPhoto();
  photo.sourceAspect = 2;
  photo.parameters.crop = { ...defaultCrop, width: 0.625, aspect: 1.25, locked: true };
  const run = new RunContext(createToolContext(photo));
  await expect(cropTool.invoke(run, '{"aspect":"original"}')).resolves.toMatchObject({
    aspect: 2,
    locked: true,
  });
  await expect(cropTool.invoke(run, '{"locked":false}')).resolves.toMatchObject({
    aspect: null,
    locked: false,
  });
  await expect(cropTool.invoke(run, '{"swapAspect":true}')).resolves.toMatchObject({
    aspect: 0.8,
    locked: true,
  });
});

it("uses the effective crop when straightening from a reference line", async () => {
  const photo = agentPhoto();
  photo.sourceAspect = 2;
  photo.renderedCrop = { ...defaultCrop, x: 0.2, y: 0.1, width: 0.6, height: 0.8 };
  const run = new RunContext(createToolContext(photo));
  const straighten = { start: { x: 0, y: 0 }, end: { x: 1, y: 0.2 } };
  await expect(cropTool.invoke(run, JSON.stringify({ straighten }))).resolves.toMatchObject({
    angle: expect.closeTo((-Math.atan2(0.2, 1.5) * 180) / Math.PI),
  });
});
