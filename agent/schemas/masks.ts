import { agentSmartMaskKinds, maskAdjustmentRanges, maxMaskLabelLength } from "@rawer/shared";
import { z } from "zod";

const adjustments = z.strictObject({
  exposure: z
    .number()
    .min(maskAdjustmentRanges.exposure[0])
    .max(maskAdjustmentRanges.exposure[1])
    .nullable(),
  shadows: z
    .number()
    .min(maskAdjustmentRanges.shadows[0])
    .max(maskAdjustmentRanges.shadows[1])
    .nullable(),
  highlights: z
    .number()
    .min(maskAdjustmentRanges.highlights[0])
    .max(maskAdjustmentRanges.highlights[1])
    .nullable(),
  saturation: z
    .number()
    .min(maskAdjustmentRanges.saturation[0])
    .max(maskAdjustmentRanges.saturation[1])
    .nullable(),
});

export const maskAdjustmentSchema = z.strictObject({
  id: z.string().min(1).max(maxMaskLabelLength),
  adjustments,
});

export const smartMaskSchema = z.strictObject({
  kind: z.enum(agentSmartMaskKinds),
  adjustments,
});
