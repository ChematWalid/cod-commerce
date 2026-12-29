import { type CollectedCashFacts, collectedCashOf, goodsPlaceOf, type OrderDetailAcceptance } from '@cod/shared';

interface OutcomeFacts extends CollectedCashFacts {
  readonly acceptanceId: string | null;
}

/** What an order whose parcel ended brought in, and what was recorded of its buyer. */
export interface OrderOutcome {
  /** The cash really collected, whole DZD; null while the goods are neither delivered, back nor lost. */
  readonly collected: number | null;
  readonly acceptance: OrderDetailAcceptance | null;
  /** Whether the parcel ended in a way that lets staff say what the buyer kept or paid. */
  readonly takesAcceptance: boolean;
}

const collectedOf = (order: CollectedCashFacts): number | null =>
  goodsPlaceOf(order) === 'away' ? null : collectedCashOf(order);

const acceptanceOf = (order: OutcomeFacts): OrderDetailAcceptance | null => {
  const { acceptanceId, acceptedTotal } = order;
  if (acceptanceId === null) return null;
  const kind = acceptedTotal === null ? 'paid-on-return' : 'partly-accepted';
  return { acceptanceId, kind, cash: collectedCashOf(order) };
};

const isUndelivered = ({ returnedAt, deliveredAt }: OutcomeFacts): boolean =>
  returnedAt !== null && deliveredAt === null;

export function orderOutcomeOf(order: OutcomeFacts): OrderOutcome {
  const place = goodsPlaceOf(order);
  return {
    collected: collectedOf(order),
    acceptance: acceptanceOf(order),
    takesAcceptance: place === 'delivered' || (place === 'back' && isUndelivered(order)),
  };
}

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
