import { z } from "zod";

const EvidenceFindingSchema = z.object({
  text: z.string(),
  quote: z.string().nullable(),
});

export const ATSResultSchema = z.object({
  atsScore: z.number().int().min(0).max(100),
  criteria: z.array(
    z.object({
      name: z.string(),
      score: z.number().int().min(0).max(100),
      weight: z.number().min(0).max(1),
      passed: z.boolean(),
      detail: z.string(),
      quote: z.string().nullable(),
      requirementQuote: z.string().nullable(),
    }),
  ).length(9),
  strengths: z.array(EvidenceFindingSchema),
  weaknesses: z.array(EvidenceFindingSchema),
  suggestions: z.array(
    z.object({
      area: z.string(),
      action: z.string(),
      priority: z.enum(["high", "medium", "low"]),
      quote: z.string().nullable(),
      supportingQuote: z.string().nullish(),
    }),
  ),
});

export type ATSResult = z.infer<typeof ATSResultSchema>;
