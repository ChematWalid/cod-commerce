import type { HoldUnavailableReason, PackProblem, Quote } from '@cod/shared';
import { orderSizeRefusalOf } from './order-size-refusal';

const PACK_NEEDS_THE_BUYER: ReadonlySet<PackProblem['reason']> = new Set(['choice-needed', 'pack-changed']);

export function holdRefusalOf({
  unavailableVariantIds,
  packProblems,
}: Pick<Quote, 'unavailableVariantIds' | 'packProblems'>): HoldUnavailableReason {
  if (unavailableVariantIds.length > 0) return 'cart_unavailable';
  const tooLarge = orderSizeRefusalOf(packProblems);
  if (tooLarge !== null) return tooLarge;
  return packProblems.some(({ reason }) => PACK_NEEDS_THE_BUYER.has(reason)) ? 'pack_changed' : 'cart_unavailable';
}
