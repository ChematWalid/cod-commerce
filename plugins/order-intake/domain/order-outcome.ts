import {
  type CollectedCashFacts,
  collectedCashOf,
  type EndedOrderFacts,
  goodsPlaceOf,
  type OrderDetailAcceptance,
  takesAcceptance,
} from '@cod/shared';

interface OutcomeFacts extends CollectedCashFacts, EndedOrderFacts {
  readonly acceptanceId: string | null;
}

/** What an order whose parcel ended brought in, and what was recorded of its buyer. */
export interface OrderOutcome {
  /** The cash really collected, whole DZD; null while the goods are neither delivered, back nor lost. */
  readonly collected: number | null;
  readonly acceptance: OrderDetailAcceptance | null;
  readonly takesAcceptance: boolean;
}

const collectedOf = (order: CollectedCashFacts): number | null =>
  goodsPlaceOf(order) === 'away' ? null : collectedCashOf(order);

const acceptanceOf = (order: OutcomeFacts): OrderDetailAcceptance | null => {
  const { acceptanceId, acceptedTotal, returnedCash } = order;
  if (acceptanceId === null) return null;
  const cash = collectedCashOf(order);
  if (acceptedTotal !== null) return { acceptanceId, kind: 'partly-accepted', cash };
  if (returnedCash === null) return { acceptanceId, kind: 'kept-everything', cash };
  return { acceptanceId, kind: cash > 0 ? 'paid-on-return' : 'back-unpaid', cash };
};

export const orderOutcomeOf = (order: OutcomeFacts): OrderOutcome => ({
  collected: collectedOf(order),
  acceptance: acceptanceOf(order),
  takesAcceptance: takesAcceptance(order),
});

/** What a list row says of an order that brought in other cash than its total, or was partly accepted. */
export interface OutcomeMarks {
  /** The cash really collected, whole DZD; absent while the parcel is out and when it is the total. */
  readonly collected?: number;
  readonly isPartlyAccepted?: true;
}

export const partlyAcceptedMarkOf = ({
  acceptedTotal,
}: Pick<CollectedCashFacts, 'acceptedTotal'>): Pick<OutcomeMarks, 'isPartlyAccepted'> =>
  acceptedTotal === null ? {} : { isPartlyAccepted: true };

export function outcomeMarksOf(order: CollectedCashFacts): OutcomeMarks {
  const collected = collectedOf(order);
  return {
    ...(collected === null || collected === order.total ? {} : { collected }),
    ...partlyAcceptedMarkOf(order),
  };
}
