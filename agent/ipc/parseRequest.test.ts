import { expect, it } from "vite-plus/test";
import { parseRequest } from "./parseRequest.ts";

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
