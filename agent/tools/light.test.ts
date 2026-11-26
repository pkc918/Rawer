import { expect, it } from "vite-plus/test";
import { RunContext } from "@openai/agents";
import { createRawer } from "../agents/rawer.ts";
import { lightTool } from "./index.ts";

// 验证 Agent 注册亮度工具，合法变更仅更新指定参数，越界和空变更被拒绝。
it("updates only the requested light parameters and rejects invalid changes", async () => {
  const parameters = {
    light: { exposure: 0.1, contrast: 15, highlights: 0, shadows: 5, whites: 0, blacks: 0 },
    color: { saturation: 20 },
  };
  const context = new RunContext({ parameters });
  const agent = createRawer({
    model: { providerId: "test", accountId: "test", modelId: "test-model" },
    teachingMode: false,
  });
  expect(agent.tools).toContain(lightTool);
  await expect(
    lightTool.invoke(
      context,
      '{"exposure":0.3,"contrast":null,"highlights":-20,"shadows":null,"whites":null,"blacks":null}',
    ),
  ).resolves.toBe(true);
  await expect(lightTool.invoke(context, '{"exposure":6}')).resolves.toBe(
    "Invalid light parameters or tool execution failed",
  );
  await expect(lightTool.invoke(context, "{}")).resolves.toBe(
    "Invalid light parameters or tool execution failed",
  );
  expect(parameters).toEqual({
    light: { exposure: 0.3, contrast: 15, highlights: -20, shadows: 5, whites: 0, blacks: 0 },
    color: { saturation: 20 },
  });
});
