import { MemorySession } from "@openai/agents";
import { expect, it } from "vite-plus/test";
import { photoInput, trimPhotoHistory } from "./input.ts";
import { agentPhoto } from "../../tests/fixtures/agentPhoto.ts";

it("trims old generated previews but retains user reference pictures and text", async () => {
  const session = new MemorySession();
  const reference = {
    role: "user" as const,
    content: [{ type: "input_image" as const, image: "data:image/jpeg;base64,reference" }],
  };
  await session.addItems([
    reference,
    ...photoInput(agentPhoto(), "first"),
    ...photoInput(agentPhoto(), "latest"),
  ]);
  await trimPhotoHistory(session);
  const items = await session.getItems();
  expect(items).toHaveLength(2);
  expect(items[0]).toEqual(reference);
  expect(JSON.stringify(items[1])).toContain("latest");
  expect(JSON.stringify(items)).not.toContain("first");
});
