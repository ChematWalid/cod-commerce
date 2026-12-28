import { z } from 'zod';

export const LINE_PROBLEM_REASONS = ['not-available', 'sold-out', 'too-few-left'] as const;
export type LineProblemReason = (typeof LINE_PROBLEM_REASONS)[number];

/** Why a quote refuses a line, by the variant the client sent; one variant may be named more than once. */
export interface LineProblem {
  variantId: string;
  reason: LineProblemReason;
}

export const lineProblemsSchema = z
  .array(z.object({ variantId: z.string(), reason: z.enum(LINE_PROBLEM_REASONS).catch('not-available') }))
  .default([]);
