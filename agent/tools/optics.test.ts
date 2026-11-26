import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { createRawer } from "../agents/rawer.ts";
import { opticsTool, type ToolContext } from "./index.ts";
import { opticsLimits } from "@rawer/shared";
it.each(Object.entries(opticsLimits))("validates both limits for %s", async (key, [min, max]) => {
  const parameters: ToolContext["parameters"] = { light: {} };
  const context = new RunContext({ parameters });
  for (const value of [min, max])
    await expect(opticsTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(true);
  for (const value of [min - 0.01, max + 0.01])
    await expect(opticsTool.invoke(context, JSON.stringify({ [key]: value }))).resolves.toBe(
      "Invalid optics parameters or tool execution failed",
    );
  expect(parameters.optics).toEqual({ [key]: max });
});
it("validates complete lens profiles and retains them when correction is disabled", async () => {
  const profile = {
    name: "test",
    make: "test",
    model: "test",
    distortion: [0.01, 0, 0],
    vignette: [0.1, 0, 0],
    aberration: [0.001, 0],
  };
  const parameters: ToolContext["parameters"] = { light: {} };
  const context = new RunContext({ parameters });
  await expect(
    opticsTool.invoke(context, JSON.stringify({ profileEnabled: true, profile })),
  ).resolves.toBe(true);
  for (const patch of [
    { name: " " },
    { distortion: [1, 0, 0] },
    { vignette: [3, 0, 0] },
    { aberration: [0.02, 0] },
    { distortion: [0, 0] },
    { extra: 1 },
  ]) {
    await expect(
      opticsTool.invoke(context, JSON.stringify({ profile: { ...profile, ...patch } })),
    ).resolves.toBe("Invalid optics parameters or tool execution failed");
  }
  await expect(opticsTool.invoke(context, '{"profileEnabled":false}')).resolves.toBe(true);
  expect(parameters.optics).toEqual({ profileEnabled: false, profile });
});
it("registers set_optics and merges only specified parameters", async () => {
  const parameters: ToolContext["parameters"] = {
    light: { exposure: 0.3 },
    optics: { enabled: false, vignette: 20, profileEnabled: false },
  };
  const context = new RunContext({ parameters });
  expect(
    createRawer({
      model: { providerId: "test", accountId: "test", modelId: "test" },
      teachingMode: false,
    }).tools,
  ).toContain(opticsTool);
  await expect(
    opticsTool.invoke(
      context,
      JSON.stringify({ distortion: -10, removeAberration: true, profileEnabled: false }),
    ),
  ).resolves.toBe(true);
  expect(parameters).toEqual({
    light: { exposure: 0.3 },
    optics: {
      enabled: false,
      vignette: 20,
      profileEnabled: false,
      distortion: -10,
      removeAberration: true,
    },
  });
  const other: ToolContext["parameters"] = { light: {} };
  await expect(
    opticsTool.invoke(
      new RunContext({ parameters: other }),
      JSON.stringify({ distortion: -10, removeAberration: true, profileEnabled: false }),
    ),
  ).resolves.toBe(true);
  expect(parameters.light).toEqual({ exposure: 0.3 });
});
it.each([
  {},
  { enabled: null },
  { enabled: 1 },
  { profileEnabled: true },
  { distortion: 101 },
  { distortionAmount: 201 },
  { purpleHue: 179 },
  { greenRange: 9 },
  { profile: {} },
  { exposure: 1 },
])("rejects invalid parameters without changing context: %j", async (changes) => {
  const parameters: ToolContext["parameters"] = {
    light: {},
    optics: { enabled: false, vignette: 20, profileEnabled: false },
  };
  await expect(
    opticsTool.invoke(new RunContext({ parameters }), JSON.stringify(changes)),
  ).resolves.toBe("Invalid optics parameters or tool execution failed");
  expect(parameters).toEqual({
    light: {},
    optics: { enabled: false, vignette: 20, profileEnabled: false },
  });
});
it("rejects missing context", async () => {
  await expect(
    opticsTool.invoke(
      new RunContext<ToolContext>(),
      JSON.stringify({ distortion: -10, removeAberration: true, profileEnabled: false }),
    ),
  ).resolves.toBe(false);
});
