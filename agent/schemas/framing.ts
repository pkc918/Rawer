import { z } from "zod";
import { cropSchema } from "./crop.ts";
import { geometrySchema } from "./geometry.ts";

export const orientationSchema = z
  .object({
    actions: z
      .array(z.enum(["left", "right", "flipX", "flipY"]))
      .min(1)
      .max(4),
  })
  .strict();

const commandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("crop"), command: cropSchema }).strict(),
  z.object({ type: z.literal("orientation"), command: orientationSchema }).strict(),
  z.object({ type: z.literal("geometry"), command: geometrySchema }).strict(),
]);
export type FramingCommand = z.infer<typeof commandSchema>;

const batchSchema = z
  .array(commandSchema)
  .min(1)
  .max(3)
  .refine((commands) => new Set(commands.map(({ type }) => type)).size === commands.length);

export function parseFramingCommands(outputs: unknown[]) {
  return batchSchema.safeParse(outputs);
}
