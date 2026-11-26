import { expect, it } from "vite-plus/test";
import { parseRequest } from "./parseRequest.ts";

// 验证非法 JSON 和不完整请求会被拒绝，且只返回可安全关联的请求标识。
it("rejects malformed requests without exposing their contents", () => {
  expect(parseRequest("not json")).toEqual({ command: null, requestId: null });
  expect(
    parseRequest(
      JSON.stringify({
        type: "generate",
        request: { requestId: "request-1" },
        connection: { apiKey: "secret" },
      }),
    ),
  ).toEqual({ command: null, requestId: "request-1" });
});
