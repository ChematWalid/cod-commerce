import { exceedsOrderUnits, type HoldUnavailableReason, type PackProblem, type Quote } from '@cod/shared';

const PACK_NEEDS_THE_BUYER: ReadonlySet<PackProblem['reason']> = new Set(['choice-needed', 'pack-changed']);

export function holdRefusalOf({
  unavailableVariantIds,
  packProblems,
}: Pick<Quote, 'unavailableVariantIds' | 'packProblems'>): HoldUnavailableReason {
  if (unavailableVariantIds.length > 0) return 'cart_unavailable';
  if (exceedsOrderUnits(packProblems)) return 'too_many_units';
  return packProblems.some(({ reason }) => PACK_NEEDS_THE_BUYER.has(reason)) ? 'pack_changed' : 'cart_unavailable';
}
