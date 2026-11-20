import process, { loadEnvFile } from "node:process";
import { z } from "zod";

const configSchema = z.object({
  DEEPSEEK_API_KEY: z.string().trim().min(1),
  DEEPSEEK_MODEL: z.string().trim().min(1),
});

export function loadConfig() {
  loadEnvFile(new URL("../.env", import.meta.url));

  const result = configSchema.safeParse(process.env);

  if (!result.success) {
    throw new Error("请检查 agent/.env 中的 DeepSeek 配置");
  }

  return {
    apiKey: result.data.DEEPSEEK_API_KEY,
    model: result.data.DEEPSEEK_MODEL,
    baseURL: "https://api.deepseek.com",
  };
}
