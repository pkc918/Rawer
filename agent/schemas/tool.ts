import { z } from "zod";

const level = z.number().finite().min(-100).max(100).optional();

export const lightSchema = z
  .object({
    exposure: z.number().finite().min(-5).max(5).optional(),
    contrast: level,
    highlights: level,
    shadows: level,
    whites: level,
    blacks: level,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);
