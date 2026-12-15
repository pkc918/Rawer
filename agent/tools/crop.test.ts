import { RunContext } from "@openai/agents";
import { defaultCrop, defaultGeometry } from "@rawer/shared";
import { expect, it } from "vite-plus/test";
import { cropTool, geometryTool, orientationTool, type ToolContext } from "./index.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";

function createContext(photo = agentPhoto()): ToolContext {
  return { parameters: { light: {} }, photo, sourceAspect: 2 };
}

const invoke = (
  tool: typeof cropTool | typeof geometryTool | typeof orientationTool,
  context: ToolContext,
  command: object,
) => tool.invoke(new RunContext(context), JSON.stringify(command));

it("validates crop parameters and records resolved framing in context", async () => {
  const photo = agentPhoto();
  const context = createContext(photo);
  const rect = { x: 0.25, y: 0.125, width: 0.5, height: 0.75 };
  await expect(invoke(cropTool, context, { rect, angle: 15 })).resolves.toContain("已提交构图修改");
  expect(context.parameters.crop).toEqual({ ...defaultCrop, ...rect, angle: 15 });
  expect(context.framingCommands).toEqual([{ type: "crop", command: { rect, angle: 15 } }]);
  expect(photo.parameters.crop).toEqual(defaultCrop);
  const resetContext = createContext(photo);
  await expect(invoke(cropTool, resetContext, { reset: true })).resolves.toContain(
    "已提交构图修改",
  );
  expect(resetContext.parameters.crop).toEqual(defaultCrop);
});

it("rejects parameters that are invalid or belong to another framing tool", async () => {
  const context = createContext();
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
    await expect(invoke(cropTool, context, input)).resolves.toBe("Invalid crop parameters");
  await expect(invoke(orientationTool, context, { actions: ["clockwise"] })).resolves.toBe(
    "Invalid orientation parameters",
  );
  for (const input of [
    { scale: 151 },
    { correction: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
    { reset: true, vertical: 20 },
  ])
    await expect(invoke(geometryTool, context, input)).resolves.toBe("Invalid geometry parameters");
  expect(context.parameters).toEqual({ light: {} });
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
  const combined = createContext(photo);
  await invoke(orientationTool, combined, { actions: ["right", "flipX"] });
  await invoke(geometryTool, combined, { horizontal: 15, constrainCrop: true });
  expect(combined.parameters).toMatchObject({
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
  expect(combined.framingCommands?.map(({ type }) => type)).toEqual(["orientation", "geometry"]);

  const original = createContext(photo);
  await invoke(orientationTool, original, { actions: ["right", "flipX"] });
  await invoke(cropTool, original, { aspect: "original" });
  expect(original.parameters.crop).toMatchObject({ aspect: 0.5, locked: true });

  const unlock = createContext(photo);
  await invoke(cropTool, unlock, { locked: false });
  expect(unlock.parameters.crop).toEqual({
    ...photo.parameters.crop,
    aspect: null,
    locked: false,
  });

  const reset = createContext(photo);
  await invoke(orientationTool, reset, { actions: ["right", "flipX"] });
  await invoke(geometryTool, reset, { reset: true });
  expect(reset.parameters.geometry).toMatchObject({
    ...defaultGeometry,
    orientation: { turns: 1, flipX: true, flipY: false },
  });
});

it("straightens and maps guided lines using the actual displayed crop", async () => {
  const photo = agentPhoto();
  photo.renderedCrop = { ...defaultCrop, x: 0.2, y: 0.1, width: 0.6, height: 0.8 };
  const guides = [
    { start: { x: 0, y: 0 }, end: { x: 1, y: 0.2 } },
    { start: { x: 0, y: 0.3 }, end: { x: 0.2, y: 1 } },
  ];
  const context = createContext(photo);
  await invoke(cropTool, context, { straighten: guides[0] });
  await invoke(geometryTool, context, { guides });
  expect(context.parameters).toMatchObject({
    crop: { angle: expect.closeTo((-Math.atan2(0.2, 1.5) * 180) / Math.PI) },
    geometry: {
      upright: "guided",
      guides: [
        { start: { x: 0.2, y: expect.closeTo(0.1) }, end: { x: 0.8, y: expect.closeTo(0.26) } },
        { start: { x: 0.2, y: expect.closeTo(0.34) }, end: { x: 0.32, y: 0.9 } },
      ],
    },
  });
  expect(context.resolveUpright).toBe(true);

  const missingGuides = createContext(photo);
  await expect(invoke(geometryTool, missingGuides, { upright: "guided" })).resolves.toContain(
    "无法应用裁剪、旋转或几何参数",
  );
  expect(missingGuides.parameters.geometry).toBeUndefined();

  const duplicate = createContext(photo);
  await invoke(cropTool, duplicate, { aspect: 1 });
  await expect(invoke(cropTool, duplicate, { angle: 5 })).resolves.toContain("各最多调用一次");
  expect(duplicate.parameters.crop).toMatchObject({ aspect: 1, angle: 0 });
});
