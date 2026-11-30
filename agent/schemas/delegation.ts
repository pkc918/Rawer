import { z } from "zod";

export const delegationSchema = z.object({ input: z.string().trim().min(1) }).strict();
