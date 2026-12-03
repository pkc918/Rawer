import { z } from "zod";

export const removalSchema = z
  .object({ dust: z.boolean(), marked: z.boolean() })
  .strict()
  .refine(({ dust, marked }) => dust || marked);
