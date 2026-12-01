import { RunContext } from "@openai/agents";
import { defaultCrop, defaultGeometry } from "@rawer/shared";
import { expect, it } from "vite-plus/test";
import { cropTool, geometryTool, orientationTool } from "./index.ts";
import { resolveFramingChanges } from "../runtime/framing.ts";
import { parseFramingCommands } from "../schemas/framing.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";

const run = new RunContext({});
const invoke = (
  tool: typeof cropTool | typeof geometryTool | typeof orientationTool,
  command: object,
) => tool.invoke(run, JSON.stringify(command));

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
  for (const input of [
    { scale: 151 },
    { correction: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
    { reset: true, vertical: 20 },
  ])
    await expect(invoke(geometryTool, input)).resolves.toBe("Invalid geometry parameters");
});

it("applies orientation and geometry together without losing the selected pixels", async () => {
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
  const geometry = await invoke(geometryTool, { horizontal: 15, constrainCrop: true });
  expect(
    resolveFramingChanges(parseFramingCommands([geometry, orientation]).data!, photo, 2),
  ).toMatchObject({
    crop: {
      x: expect.closeTo(0.15),
      y: 0.1,
      width: 0.6,
      height: 0.5,
      aspect: 0.6,
      angle: -5,
      locked: true,
    },
    geometry: {
      vertical: 20,
      horizontal: 15,
      constrainCrop: true,
      orientation: { turns: 1, flipX: true, flipY: false },
    },
  });
  const original = await invoke(cropTool, { aspect: "original" });
  expect(
    resolveFramingChanges(parseFramingCommands([original, orientation]).data!, photo, 2),
  ).toMatchObject({ crop: { aspect: 0.5, locked: true } });
  const unlock = await invoke(cropTool, { locked: false });
  expect(resolveFramingChanges(parseFramingCommands([unlock]).data!, photo, 2)).toEqual({
    crop: { ...photo.parameters.crop, aspect: null, locked: false },
  });
  const reset = await invoke(geometryTool, { reset: true });
  expect(
    resolveFramingChanges(parseFramingCommands([orientation, reset]).data!, photo, 2),
  ).toMatchObject({
    geometry: { ...defaultGeometry, orientation: { turns: 1, flipX: true, flipY: false } },
  });
});

it("straightens and maps guided lines using the actual displayed crop", async () => {
  const photo = agentPhoto();
  photo.renderedCrop = { ...defaultCrop, x: 0.2, y: 0.1, width: 0.6, height: 0.8 };
  const guides = [
    { start: { x: 0, y: 0 }, end: { x: 1, y: 0.2 } },
    { start: { x: 0, y: 0.3 }, end: { x: 0.2, y: 1 } },
  ];
  const crop = await invoke(cropTool, { straighten: guides[0] });
  const geometry = await invoke(geometryTool, { guides });
  expect(
    resolveFramingChanges(parseFramingCommands([crop, geometry]).data!, photo, 2),
  ).toMatchObject({
    crop: { angle: expect.closeTo((-Math.atan2(0.2, 1.5) * 180) / Math.PI) },
    geometry: {
      upright: "guided",
      guides: [
        { start: { x: 0.2, y: expect.closeTo(0.1) }, end: { x: 0.8, y: expect.closeTo(0.26) } },
        { start: { x: 0.2, y: expect.closeTo(0.34) }, end: { x: 0.32, y: 0.9 } },
      ],
    },
    resolveUpright: true,
  });
  const missingGuides = await invoke(geometryTool, { upright: "guided" });
  expect(() =>
    resolveFramingChanges(parseFramingCommands([missingGuides]).data!, photo, 2),
  ).toThrow("Guided Upright needs at least two guide lines");
});
