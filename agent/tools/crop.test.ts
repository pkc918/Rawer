import { RunContext } from "@openai/agents";
import { defaultCrop, defaultGeometry } from "@rawer/shared";
import { expect, it } from "vite-plus/test";
import { cropTool, orientationTool } from "./index.ts";
import { resolveFramingChanges } from "../runtime/framing.ts";
import { parseFramingCommands } from "../schemas/framing.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";

const run = new RunContext({});
const invoke = (tool: typeof cropTool | typeof orientationTool, command: object) =>
  tool.invoke(run, JSON.stringify(command));

it("validates crop parameters and leaves the input photo untouched", async () => {
  const photo = agentPhoto();
  const rect = { x: 0.25, y: 0.125, width: 0.5, height: 0.75 };
  const result = await invoke(cropTool, { rect, angle: 15 });
  expect(result).toEqual({ type: "crop", command: { rect, angle: 15 } });
  expect(resolveFramingChanges(parseFramingCommands([result]).data!, photo, 2)).toEqual({
    crop: { ...defaultCrop, ...rect, angle: 15 },
  });
  const reset = await invoke(cropTool, { reset: true });
  expect(resolveFramingChanges(parseFramingCommands([reset]).data!, photo, 2)).toEqual({
    crop: defaultCrop,
  });
  expect(photo.parameters.crop).toEqual(defaultCrop);
});

it("rejects parameters that are invalid or belong to another framing tool", async () => {
  for (const input of [
    {},
    { rect: { x: 0.75, y: 0, width: 0.5, height: 1 } },
    { rect: { x: 0, y: 0, width: 0.5 } },
    { angle: 181 },
    { aspect: 0 },
    { reset: true, angle: 0 },
    { actions: ["right"] },
    { upright: "level" },
    { straighten: { start: { x: 0, y: 0 }, end: { x: 0, y: 0 } } },
  ])
    await expect(invoke(cropTool, input)).resolves.toBe("Invalid crop parameters");
  await expect(invoke(orientationTool, { actions: ["clockwise"] })).resolves.toBe(
    "Invalid orientation parameters",
  );
});

it("applies rotation and flipping without losing the selected pixels", async () => {
  const photo = agentPhoto();
  photo.parameters.crop = {
    ...defaultCrop,
    x: 0.1,
    y: 0.15,
    width: 0.5,
    height: 0.6,
    aspect: 5 / 3,
    locked: true,
    angle: 5,
  };
  photo.geometry = { ...defaultGeometry, vertical: 20 };
  const orientation = await invoke(orientationTool, { actions: ["right", "flipX"] });
  expect(resolveFramingChanges(parseFramingCommands([orientation]).data!, photo, 2)).toMatchObject({
    crop: {
      x: expect.closeTo(0.15),
      y: 0.1,
      width: 0.6,
      height: 0.5,
      aspect: 0.6,
      angle: -5,
      locked: true,
    },
    geometry: { vertical: 20, orientation: { turns: 1, flipX: true, flipY: false } },
  });
});

it("straightens a reference line using the effective crop", async () => {
  const photo = agentPhoto();
  photo.renderedCrop = { ...defaultCrop, x: 0.2, y: 0.1, width: 0.6, height: 0.8 };
  const crop = await invoke(cropTool, {
    straighten: { start: { x: 0, y: 0 }, end: { x: 1, y: 0.2 } },
  });
  expect(resolveFramingChanges(parseFramingCommands([crop]).data!, photo, 2)).toMatchObject({
    crop: { angle: expect.closeTo((-Math.atan2(0.2, 1.5) * 180) / Math.PI) },
  });
});
