import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { curveChannels, linearCurve, resolveCurves } from "@rawer/shared";
import { createRawer } from "../agents/rawer.ts";
import { curvesTool, type ToolContext } from "./index.ts";

it("registers set_curves and merges partial regions without losing other tool edits", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    color: { saturation: 20 },
    effects: { grain: 30 },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test-model" },
      teachingMode: false,
    }).tools,
  ).toContain(curvesTool);
  const points = [
    { x: 0, y: 10 },
    { x: 128, y: 150 },
    { x: 255, y: 245 },
  ];
  await expect(
    curvesTool.invoke(
      context,
      JSON.stringify({
        rgb: points,
        red: null,
        green: null,
        blue: null,
        refineSaturation: null,
        parametric: {
          shadows: -20,
          darks: null,
          lights: null,
          highlights: null,
          splits: [32, 128, 224],
        },
      }),
    ),
  ).resolves.toBe(true);
  await expect(
    curvesTool.invoke(context, '{"parametric":{"lights":25},"refineSaturation":0}'),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    color: { saturation: 20 },
    effects: { grain: 30 },
    curves: {
      rgb: points,
      parametric: { shadows: -20, lights: 25, splits: [32, 128, 224] },
      refineSaturation: 0,
    },
  });
  await expect(
    curvesTool.invoke(
      context,
      JSON.stringify({
        rgb: linearCurve(),
        parametric: { shadows: null, darks: null, lights: null, highlights: null, splits: null },
      }),
    ),
  ).resolves.toBe(true);
  expect(parameters.curves?.rgb).toEqual(linearCurve());
  expect(parameters.curves?.parametric).toEqual({
    shadows: -20,
    lights: 25,
    splits: [32, 128, 224],
  });
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    curvesTool.invoke(new RunContext({ parameters: other }), '{"refineSaturation":50}'),
  ).resolves.toBe(true);
  expect(other).toEqual({ light: {}, curves: { refineSaturation: 50 } });
});

it.each(curveChannels)(
  "accepts 2 and 32 points, clipped endpoints and reversed output for %s",
  async (channel) => {
    const parameters: ToolContext["parameters"] = { light: {} };
    const context = new RunContext({ parameters });
    for (const points of [
      [
        { x: 10, y: 255 },
        { x: 240, y: 0 },
      ],
      Array.from({ length: 32 }, (_, i) => ({ x: i * 8, y: 255 - i * 8 })),
    ]) {
      await expect(curvesTool.invoke(context, JSON.stringify({ [channel]: points }))).resolves.toBe(
        true,
      );
      expect(parameters.curves?.[channel]).toEqual(points);
    }
  },
);

it("accepts full settings for a reset and preserves nested snapshots", async () => {
  const previous = {
    parametric: { shadows: -20, splits: [32, 128, 224] as [number, number, number] },
  };
  const parameters: ToolContext["parameters"] = { light: {}, curves: previous };
  await expect(
    curvesTool.invoke(new RunContext({ parameters }), JSON.stringify(resolveCurves())),
  ).resolves.toBe(true);
  expect(parameters.curves).toEqual(resolveCurves());
  expect(previous).toEqual({ parametric: { shadows: -20, splits: [32, 128, 224] } });
  parameters.curves!.parametric!.splits![0] = 10;
  expect(previous.parametric.splits[0]).toBe(32);
});

it.each([
  {},
  { rgb: null },
  { parametric: {} },
  { parametric: { lights: null } },
  { exposure: 1 },
  { parametric: { amount: 10 } },
  { parametric: { lights: "10" } },
  { rgb: [] },
  { rgb: [{ x: 0, y: 0 }] },
  { rgb: Array.from({ length: 33 }, (_, i) => ({ x: i, y: i })) },
  {
    rgb: [
      { x: 0, y: 0 },
      { x: 0, y: 255 },
    ],
  },
  {
    rgb: [
      { x: 255, y: 255 },
      { x: 0, y: 0 },
    ],
  },
  {
    red: [
      { x: 0, y: 0 },
      { x: 255, y: 256 },
    ],
  },
  {
    blue: [
      { x: -1, y: 0 },
      { x: 255, y: 255 },
    ],
  },
  {
    green: [
      { x: 0.5, y: 0 },
      { x: 255, y: 255 },
    ],
  },
  {
    rgb: [
      { x: 0, y: 0, extra: 1 },
      { x: 255, y: 255 },
    ],
  },
  { parametric: { splits: [64, 64, 192] } },
  { parametric: { splits: [0, 128, 192] } },
  { parametric: { splits: [64, 128, 255] } },
  { parametric: { splits: [64, 192] } },
  { parametric: { splits: [64, 128.5, 192] } },
  { parametric: { shadows: -101 } },
  { parametric: { highlights: 101 } },
  { refineSaturation: -1 },
  { refineSaturation: 101 },
])("rejects invalid curves without modifying context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    curves: { parametric: { lights: 25 } },
  };
  await expect(
    curvesTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid curve parameters or tool execution failed");
  expect(parameters).toEqual({ light: {}, curves: { parametric: { lights: 25 } } });
});

it("returns failure without a tool context", async () => {
  await expect(
    curvesTool.invoke(new RunContext<ToolContext>(), '{"refineSaturation":50}'),
  ).resolves.toBe(false);
});
