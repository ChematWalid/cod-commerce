import { type CollectedCashFacts, collectedCashOf, collectedCashSql, PAYOUT_AWAITING } from '@cod/shared';

interface PayoutFacts extends CollectedCashFacts {
  readonly payoutState: string | null;
}

const isCashWithCarrier = (order: PayoutFacts): boolean =>
  (order.deliveredAt !== null || order.returnedCash !== null) && collectedCashOf(order) > 0;

export const payoutStateOf = (order: PayoutFacts): string | null =>
  order.payoutState ?? (isCashWithCarrier(order) ? PAYOUT_AWAITING : null);

export const awaitsPayoutSql = (alias: string): string =>
  `(${alias}."payoutState" IS NULL AND (${alias}."deliveredAt" IS NOT NULL OR ${alias}."returnedCash" IS NOT NULL)
    AND ${collectedCashSql(alias)} > 0)`;
