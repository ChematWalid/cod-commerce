import { z } from 'zod';
import { MAX_ORDER_PACKED_PRODUCTS, MAX_ORDER_UNITS } from './pack-contents';

const ORDER_SIZE_REASONS = ['too-many-units', 'too-many-products'] as const;

export const LINE_PROBLEM_REASONS = [
  'not-available',
  'sold-out',
  'too-few-left',
  'choice-needed',
  'pack-changed',
  ...ORDER_SIZE_REASONS,
] as const;
export type LineProblemReason = (typeof LINE_PROBLEM_REASONS)[number];

/** The number the text of a reason names, for the reasons that have a limit. */
export const LINE_PROBLEM_LIMITS: Readonly<Partial<Record<LineProblemReason, number>>> = {
  'too-many-units': MAX_ORDER_UNITS,
  'too-many-products': MAX_ORDER_PACKED_PRODUCTS,
};

/** Why a quote refuses a line, by the variant the client sent; `line` is the index of the line as sent, for a pack. */
export interface LineProblem {
  variantId: string;
  reason: LineProblemReason;
  line?: number | null;
}

export const lineProblemsSchema = z
  .array(
    z.object({
      variantId: z.string(),
      reason: z.enum(LINE_PROBLEM_REASONS).catch('not-available'),
      line: z.int().nonnegative().nullish(),
    }),
  )
  .default([]);

const CART_REFUSALS = ['unavailable', 'pack', ...ORDER_SIZE_REASONS] as const;
export type CartRefusal = (typeof CART_REFUSALS)[number];

const REFUSAL_OF_REASON: Readonly<Record<LineProblemReason, CartRefusal>> = {
  'not-available': 'unavailable',
  'sold-out': 'unavailable',
  'too-few-left': 'unavailable',
  'choice-needed': 'pack',
  'pack-changed': 'pack',
  'too-many-units': 'too-many-units',
  'too-many-products': 'too-many-products',
};

/** What a cart with these problems is refused for as a whole: a line to take out, then a pack to pick again, then its size. */
export function cartRefusalOf(problems: readonly LineProblem[]): CartRefusal {
  const refusals = new Set(problems.map(({ reason }) => REFUSAL_OF_REASON[reason]));
  return CART_REFUSALS.find((refusal) => refusals.has(refusal)) ?? 'unavailable';
}

/** Whether the buyer mends the line by choosing the products of its pack again. */
export const asksToChooseAgain = (reason: LineProblemReason): boolean => REFUSAL_OF_REASON[reason] === 'pack';
