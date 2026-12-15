import { RunContext } from "@openai/agents";
import { expect, it } from "vite-plus/test";
import { rawerTools } from "../agents/rawer.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";
import { photoAnalysisTool } from "./analysis.ts";
import type { ToolContext } from "./context.ts";

it("returns the current snapshot analysis without changing edits", async () => {
  const photo = agentPhoto();
  const parameters: ToolContext["parameters"] = { light: {} };
  const context = new RunContext({ photo, parameters });
  expect(rawerTools).toContain(photoAnalysisTool);
  await expect(photoAnalysisTool.invoke(context, "{}")).resolves.toBe(
    JSON.stringify(photo.analysis),
  );
  expect(parameters).toEqual({ light: {} });
});

it("reports missing analysis and rejects unknown arguments", async () => {
  const photo = agentPhoto();
  delete photo.analysis;
  const context = new RunContext({ photo, parameters: { light: {} } });
  await expect(photoAnalysisTool.invoke(context, "{}")).resolves.toBe(
    "当前预览没有可用的图像分析数据。",
  );
  for (const args of ["{", '{"detail":true}', "null"])
    await expect(
      photoAnalysisTool.invoke(
        new RunContext({ photo: agentPhoto(), parameters: { light: {} } }),
        args,
      ),
    ).resolves.toBe("图像分析参数无效。");
});
