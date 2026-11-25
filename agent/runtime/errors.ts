export class AgentInputError extends Error {}

export function modelErrorMessage(error: unknown): string {
  if (error instanceof AgentInputError) return error.message;
  const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
  if (status === 401 || status === 403) return "模型认证失败，请检查供应商 API Key 和访问权限";
  if (status === 429) return "供应商限流或额度不足，请稍后重试";
  if (status === 400 || status === 404) return "模型不支持当前请求，请检查所选模型与附件类型";
  if (error instanceof Error && /timeout|abort/i.test(error.name)) return "回答超时，请稍后重试";
  return "生成回答失败，请检查供应商配置和网络后重试";
}
